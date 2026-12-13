import { cleanup, create, derive, effect, source, values } from "@rbxts/vide";
import { UserInputService } from "@rbxts/services";
import { PetController } from "client/controllers/PetController";
import { Network } from "shared/network/Network";
import { OverlayController } from "client/controllers/OverlayController";
import { fillViewport, PetViewport } from "client/controllers/pets/PetVisuals";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import {
	equippedPetMultiplier, getPet, getPetMultiplier, rarityRank,
} from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import { formatCompact } from "shared/utils/FormatNumber";

type SortMode = "Power" | "Rarity" | "Newest";
type QuickFilter = "All" | "Locked" | "Shiny";
type ActionMode = "Equip" | "Lock" | "Delete";

const SORT_MODES: SortMode[] = ["Power", "Rarity", "Newest"];
const WHITE = Color3.fromRGB(255, 255, 255);
const BLACK = Color3.fromRGB(0, 0, 0);
const OUTLINE = Theme.colors.outline;
const BLUE_PANEL = new ColorSequence(Color3.fromRGB(55, 165, 255), Color3.fromRGB(25, 115, 230));
const CONFIRM_SECONDS = 3;
const EXIST_TTL = 30;
const EXIST_RETRY = 4;
const EXIST_DELAY = 0.12;

function rarityGradient(color: Color3): ColorSequence {
	return new ColorSequence(color.Lerp(WHITE, 0.25), color.Lerp(BLACK, 0.15));
}

function titleCase(text: string): string {
	return string.upper(string.sub(text, 1, 1)) + string.lower(string.sub(text, 2));
}

const existCache = new Map<string, { count: number | undefined; at: number }>();
const existPending = new Set<string>();

function existKey(record: PetRecord): string {
	return record.PetId + ":" + (record.Variant ?? "Normal") + ":" + (record.Shiny ? "S" : "N");
}

function requestExist(record: PetRecord, onUpdate: () => void) {
	const key = existKey(record);
	const cached = existCache.get(key);
	const ttl = cached?.count !== undefined ? EXIST_TTL : EXIST_RETRY;
	if (cached && os.clock() - cached.at < ttl) {
		onUpdate();
		return;
	}
	if (existPending.has(key)) return;
	existPending.add(key);
	task.spawn(() => {
		const [ok, count] = pcall(() =>
			Network.invokeServer("GetPetExist", record.PetId, record.Variant ?? "Normal", record.Shiny === true),
		);
		existPending.delete(key);
		existCache.set(key, { count: ok ? (count as number | undefined) : undefined, at: os.clock() });
		onUpdate();
	});
}

function matchesQuery(record: PetRecord, query: string): boolean {
	if (query.size() === 0) return true;
	const definition = getPet(record.PetId);
	const text = string.lower(
		(definition?.Name ?? record.PetId) + " " + (definition?.Rarity ?? "") + " " + (record.Variant ?? "Normal") +
		(record.Shiny ? " shiny" : "") + (record.Locked ? " locked" : "") + (record.Equipped ? " equipped" : ""),
	);
	return string.find(text, query, 1, true)[0] !== undefined;
}

function sortRecords(list: PetRecord[], mode: SortMode) {
	const power = new Map<string, number>();
	const rank = new Map<string, number>();
	for (const record of list) {
		power.set(record.Id, getPetMultiplier(record));
		const definition = getPet(record.PetId);
		rank.set(record.Id, definition ? rarityRank(definition.Rarity) : -1);
	}
	list.sort((a, b) => {
		if (mode === "Rarity" && rank.get(a.Id) !== rank.get(b.Id)) return (rank.get(a.Id) ?? 0) > (rank.get(b.Id) ?? 0);
		if (mode === "Newest" && a.AcquiredAt !== b.AcquiredAt) return a.AcquiredAt > b.AcquiredAt;
		if (power.get(a.Id) !== power.get(b.Id)) return (power.get(a.Id) ?? 0) > (power.get(b.Id) ?? 0);
		return a.Id < b.Id;
	});
}

function makeText(name: string, text: string | (() => string), size: number, color: Color3, font = Theme.fonts.bold) {
	return create("TextLabel")({
		Name: name,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Text: text,
		TextSize: size,
		FontFace: font,
		TextColor3: color,
		TextWrapped: true,
	});
}

function makePill(name: string, text: string | (() => string), color: Color3, width: number) {
	return create("Frame")({
		Name: name,
		Size: UDim2.fromOffset(width, 25),
		BackgroundColor3: color,
		BorderSizePixel: 0,
		0: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		1: create("TextLabel")({
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Text: text,
			TextSize: 13,
			FontFace: Theme.fonts.display,
			TextColor3: WHITE,
			0: create("UIStroke")({ Color: BLACK, Thickness: 1.5 }),
		}),
	});
}

export function PetsPanel() {
	const open = UiStore.isOpen("pets");
	const shown = derive(() => PetController.pets());
	const equippedLimit = PetController.equippedLimit;
	const storageLimit = PetController.storageLimit;

	const query = source("");
	const searchVisible = source(false);
	const sortMode = source<SortMode>("Power");
	const quickFilter = source<QuickFilter>("All");
	const actionMode = source<ActionMode>("Equip");
	const selectedId = source<string | undefined>(undefined);
	const checkedIds = source<string[]>([]);
	const confirmKey = source("");
	const existVersion = source(0);
	let confirmToken = 0;
	let lastClickedId = "";
	let lastClickedAt = 0;

	const byId = derive(() => {
		const map = new Map<string, PetRecord>();
		for (const record of shown()) map.set(record.Id, record);
		return map;
	});
	const equipped = derive(() => shown().filter((record) => record.Equipped));
	const otherPets = derive(() => shown().filter((record) => !record.Equipped));
	const equippedPower = derive(() => equippedPetMultiplier(equipped()));
	const selected = derive(() => {
		const id = selectedId();
		return id ? byId().get(id) : undefined;
	});
	const visibleOtherIds = derive(() => {
		const q = string.lower(query());
		const filter = quickFilter();
		const list = otherPets().filter((record) => {
			if (!matchesQuery(record, q)) return false;
			if (filter === "Locked" && !record.Locked) return false;
			if (filter === "Shiny" && !record.Shiny) return false;
			return true;
		});
		sortRecords(list, sortMode());
		return list.map((record) => record.Id);
	});
	const isChecked = (id: string) => checkedIds().includes(id);

	effect(() => {
		const current = selected();
		if (!current) return;
		const key = existKey(current);
		task.delay(EXIST_DELAY, () => {
			if (selected() && existKey(selected()!) === key) requestExist(current, () => existVersion(existVersion() + 1));
		});
	});
	effect(() => {
		if (selectedId() !== undefined && !selected()) selectedId(undefined);
	});

	function askConfirm(key: string): boolean {
		if (confirmKey() === key) {
			confirmToken++;
			confirmKey("");
			return true;
		}
		confirmKey(key);
		const token = ++confirmToken;
		task.delay(CONFIRM_SECONDS, () => {
			if (token === confirmToken) confirmKey("");
		});
		return false;
	}

	function switchMode(target: ActionMode) {
		checkedIds([]);
		confirmKey("");
		actionMode(actionMode() === target ? "Equip" : target);
	}

	function onCardClick(id: string) {
		const record = byId().get(id);
		if (!record) return;
		const mode = actionMode();
		if (mode === "Lock") {
			PetController.setPetLocked(id, !record.Locked);
			selectedId(id);
			return;
		}
		if (mode === "Delete") {
			if (record.Locked || record.Equipped) return;
			const current = checkedIds();
			checkedIds(current.includes(id) ? current.filter((other) => other !== id) : [...current, id]);
			selectedId(id);
			return;
		}

		const now = os.clock();
		const isDoubleClick = lastClickedId === id && now - lastClickedAt <= 0.32;
		lastClickedId = id;
		lastClickedAt = now;
		selectedId(id);
		if (isDoubleClick) {
			PetController.setEquipped(id, !record.Equipped);
			lastClickedAt = 0;
		}
	}

	function Card(id: string, index: () => number, equippedCard = false) {
		const record = () => byId().get(id);
		const definition = () => {
			const current = record();
			return current ? getPet(current.PetId) : undefined;
		};
		const rarityColor = () => {
			const def = definition();
			return def ? Theme.rarity[def.Rarity] : Theme.rarity.Common;
		};
		const background = () => {
			const variant = record()?.Variant;
			if (variant === "Gold") return Theme.petCard.gold;
			if (variant === "Rainbow") return Theme.gradients.rainbow;
			return rarityGradient(rarityColor());
		};
		const isSelected = () => selectedId() === id;
		const cardSize = equippedCard ? 76 : 86;
		const viewportSize = equippedCard ? 58 : 70;
		const action = FeatureButton({
			name: "PetCard_" + id,
			size: UDim2.fromScale(1, 1),
			position: UDim2.fromScale(0.5, 0.5),
			anchorPoint: new Vector2(0.5, 0.5),
			faceTransparency: 1,
			lipHeight: 0,
			outlineThickness: 0,
			hoverScale: 1.04,
			pressScale: 0.97,
			zIndex: 10,
			content: create("Frame")({ Size: UDim2.fromScale(1, 1), BackgroundTransparency: 1 }),
			onClick: () => onCardClick(id),
		});
		const viewport = PetViewport({
			name: "PetModel",
			size: UDim2.fromOffset(viewportSize, viewportSize),
			position: UDim2.fromScale(0.5, 0.42),
			anchorPoint: new Vector2(0.5, 0.5),
			backgroundColor: Color3.fromRGB(255, 255, 255),
			cornerRadius: 9,
		}, record()?.PetId ?? "", record()?.Variant ?? "Normal");
		viewport.ZIndex = 3;

		const card = create("Frame")({
			Name: "PetCard",
			Size: UDim2.fromOffset(cardSize, cardSize),
			LayoutOrder: index,
			BackgroundColor3: WHITE,
			BorderSizePixel: 0,
			ZIndex: () => (isSelected() ? 5 : 1),
			0: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
			1: create("UIGradient")({ Color: background, Rotation: () => record()?.Variant === "Rainbow" ? 35 : 90 }),
			2: create("UIStroke")({
				Color: () => isChecked(id) ? Color3.fromRGB(245, 45, 65) : isSelected() ? WHITE : OUTLINE,
				Thickness: () => isChecked(id) || isSelected() ? 4 : 3,
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			}),
			3: viewport,
			4: create("TextLabel")({
				Name: "Power",
				Size: new UDim2(1, -8, 0, equippedCard ? 18 : 20),
				Position: new UDim2(0, 5, 1, -3),
				AnchorPoint: new Vector2(0, 1),
				BackgroundTransparency: 1,
				Text: () => {
					const current = record();
					return current ? "x" + formatCompact(getPetMultiplier(current)) : "";
				},
				TextSize: equippedCard ? 14 : 16,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				TextXAlignment: Enum.TextXAlignment.Left,
				ZIndex: 5,
				0: create("UIStroke")({ Color: BLACK, Thickness: 2.5 }),
			}),
			5: create("TextLabel")({
				Name: "VariantRibbon",
				Size: UDim2.fromOffset(60, 16),
				Position: new UDim2(1, 4, 0, 8),
				AnchorPoint: new Vector2(1, 0),
				Rotation: 38,
				BackgroundColor3: () => record()?.Variant === "Gold" ? Color3.fromRGB(255, 190, 45) : Color3.fromRGB(165, 85, 245),
				BorderSizePixel: 0,
				Visible: () => !equippedCard && (record()?.Variant === "Gold" || record()?.Variant === "Rainbow"),
				Text: () => record()?.Variant === "Gold" ? "GOLDEN" : "RAINBOW",
				TextSize: 9,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				ZIndex: 6,
				0: create("UIStroke")({ Color: BLACK, Thickness: 1 }),
			}),
			6: create("TextLabel")({
				Name: "LockBadge",
				Size: UDim2.fromOffset(20, 20),
				Position: UDim2.fromOffset(4, 4),
				BackgroundTransparency: 1,
				Text: () => record()?.Locked ? "🔒" : "",
				TextSize: 14,
				ZIndex: 6,
			}),
			7: create("TextLabel")({
				Name: "EquippedCheck",
				Size: UDim2.fromOffset(23, 23),
				Position: new UDim2(1, -3, 1, -3),
				AnchorPoint: new Vector2(1, 1),
				BackgroundColor3: Color3.fromRGB(55, 205, 85),
				BorderSizePixel: 0,
				Visible: () => equippedCard || record()?.Equipped === true,
				Text: "✓",
				TextSize: 17,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				ZIndex: 7,
				0: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				1: create("UIStroke")({ Color: BLACK, Thickness: 2 }),
				2: create("UIStroke")({ Color: BLACK, Thickness: 1.5 }),
			}),
			8: create("Frame")({
				Name: "DeleteOverlay",
				Size: UDim2.fromScale(1, 1),
				BackgroundColor3: Color3.fromRGB(235, 45, 65),
				BackgroundTransparency: 0.42,
				BorderSizePixel: 0,
				Visible: () => isChecked(id),
				ZIndex: 4,
				0: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
				1: create("TextLabel")({
					Size: UDim2.fromScale(1, 1),
					BackgroundTransparency: 1,
					Text: "✕",
					TextSize: 38,
					FontFace: Theme.fonts.display,
					TextColor3: WHITE,
					ZIndex: 5,
					0: create("UIStroke")({ Color: BLACK, Thickness: 3 }),
				}),
			}),
			9: action,
		});

		const overlay = OverlayController.Bind(action, (tooltip) => {
			const current = record();
			const def = definition();
			const variant = current?.Variant ?? "Normal";
			const preset = Theme.overlay.pet;
			tooltip.AddBlock("Title", def?.Name ?? "Unknown Pet", {
				textSize: 26, textColor: WHITE, strokeThickness: 4,
				gradient: variant === "Gold" ? Theme.petCard.gold : variant === "Rainbow" ? Theme.gradients.rainbow : undefined,
			});
			tooltip.AddBlock("Rarity", def ? titleCase(def.Rarity) : "Unknown", { textSize: 20, textColor: rarityColor() });
			tooltip.AddBlock("Variant", "", { textSize: 18, textColor: WHITE });
			tooltip.AddBlock("Shiny", "", { textSize: 18, textColor: preset.shiny });
			tooltip.AddBlock("Div");
			tooltip.AddBlock("Power", "", { textSize: 21, textColor: preset.power });
			tooltip.AddBlock("Equipped", "", { textSize: 18, textColor: preset.equipped });
			tooltip.AddBlock("Lock", "", { textSize: 18, textColor: preset.locked });
			tooltip.AddBlock("Div");
			tooltip.AddBlock("Exist", "", { textSize: 18, textColor: preset.exist });
			tooltip.SetDynamicHolder("Variant", () => {
				const value = record()?.Variant;
				return value === "Gold" ? "Golden" : value === "Rainbow" ? "Rainbow" : "";
			});
			tooltip.SetDynamicHolder("Shiny", () => record()?.Shiny ? "✨ Shiny" : "");
			tooltip.SetDynamicHolder("Power", () => {
				const value = record();
				return value ? "x" + string.format("%.2f", getPetMultiplier(value)) + " Click Power" : "";
			});
			tooltip.SetDynamicHolder("Equipped", () => record()?.Equipped ? "✓ Equipped" : "");
			tooltip.SetDynamicHolder("Lock", () => record()?.Locked ? "🔒 Locked" : "");
			tooltip.SetDynamicHolder("Exist", () => {
				const value = record();
				if (!value) return "";
				const count = existCache.get(existKey(value))?.count;
				return count !== undefined ? formatCompact(count) + " Exist" : "...";
			});
			if (current) task.delay(EXIST_DELAY, () => { if (tooltip.Template) requestExist(current, () => tooltip.RefreshHolder("Exist")); });
		});
		overlay.SetTheme("pet", rarityColor());
		cleanup(() => overlay.Destroy());
		return card;
	}

	const equippedCards = values(derive(() => equipped().map((record) => record.Id)), (id, index) => Card(id, index, true));
	const otherCards = values(visibleOtherIds, (id, index) => Card(id, index, false));

	const searchBox = create("TextBox")({
		Name: "SearchInput",
		Size: UDim2.fromOffset(174, 38),
		Position: new UDim2(1, -258, 0, 12),
		BackgroundColor3: Color3.fromRGB(242, 246, 255),
		BorderSizePixel: 0,
		Visible: searchVisible,
		ClearTextOnFocus: false,
		PlaceholderText: "Search pets...",
		PlaceholderColor3: Color3.fromRGB(125, 135, 155),
		Text: "",
		TextColor3: Color3.fromRGB(30, 35, 55),
		TextSize: 16,
		FontFace: Theme.fonts.bold,
		TextXAlignment: Enum.TextXAlignment.Left,
		0: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
		1: create("UIPadding")({ PaddingLeft: new UDim(0, 10), PaddingRight: new UDim(0, 8) }),
		2: create("UIStroke")({ Color: OUTLINE, Thickness: 2 }),
	}) as TextBox;
	cleanup(searchBox.GetPropertyChangedSignal("Text").Connect(() => query(searchBox.Text)));

	const searchButton = FeatureButton({
		name: "SearchToggle",
		text: "🔍",
		size: UDim2.fromOffset(42, 42),
		position: new UDim2(1, -222, 0, 10),
		anchorPoint: new Vector2(1, 0),
		textSize: 21,
		cornerRadius: 11,
		gradient: Theme.gradients.blue,
		onClick: () => {
			const next = !searchVisible();
			searchVisible(next);
			if (next) task.defer(() => searchBox.CaptureFocus());
			else {
				searchBox.ReleaseFocus();
				searchBox.Text = "";
				query("");
			}
		},
	});
	const filterButtons = create("Frame")({
		Name: "QuickFilters",
		Size: UDim2.fromOffset(126, 42),
		Position: new UDim2(1, -90, 0, 10),
		AnchorPoint: new Vector2(1, 0),
		BackgroundTransparency: 1,
		0: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			HorizontalAlignment: Enum.HorizontalAlignment.Right,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			Padding: new UDim(0, 3),
		}),
		1: FeatureButton({
			name: "FilterAll", text: "ALL", size: UDim2.fromOffset(38, 38), textSize: 12, cornerRadius: 9,
			gradient: () => quickFilter() === "All" ? Theme.gradients.blue : new ColorSequence(Color3.fromRGB(160, 170, 190), Color3.fromRGB(105, 115, 140)),
			onClick: () => quickFilter("All"),
		}),
		2: FeatureButton({
			name: "FilterLocked", text: "🔒", size: UDim2.fromOffset(38, 38), textSize: 15, cornerRadius: 9,
			gradient: () => quickFilter() === "Locked" ? Theme.gradients.blue : new ColorSequence(Color3.fromRGB(160, 170, 190), Color3.fromRGB(105, 115, 140)),
			onClick: () => quickFilter("Locked"),
		}),
		3: FeatureButton({
			name: "FilterShiny", text: "✨", size: UDim2.fromOffset(38, 38), textSize: 15, cornerRadius: 9,
			gradient: () => quickFilter() === "Shiny" ? Theme.gradients.blue : new ColorSequence(Color3.fromRGB(160, 170, 190), Color3.fromRGB(105, 115, 140)),
			onClick: () => quickFilter("Shiny"),
		}),
	});
	const closeButton = FeatureButton({
		name: "PetsClose",
		text: "X",
		size: UDim2.fromOffset(48, 48),
		position: new UDim2(1, -12, 0, -12),
		anchorPoint: new Vector2(1, 0),
		gradient: Theme.gradients.windowClose,
		outlineColor: OUTLINE,
		outlineThickness: 3,
		cornerRadius: 11,
		lipHeight: 6,
		textSize: 30,
		zIndex: 20,
		onClick: () => {
			if (!UiStore.isTransitioning()) UiStore.close("pets");
		},
	});

	const teamPower = create("TextLabel")({
		Name: "TeamPower",
		Size: new UDim2(1, 0, 0, 28),
		Position: UDim2.fromOffset(0, 53),
		BackgroundTransparency: 1,
		Text: () => "💠 Team Power x" + formatCompact(equippedPower()),
		TextSize: 21,
		FontFace: Theme.fonts.display,
		TextColor3: Color3.fromRGB(55, 135, 225),
		TextXAlignment: Enum.TextXAlignment.Center,
		0: create("UIStroke")({ Color: WHITE, Thickness: 1.2 }),
	});
	const equippedHolder = create("Frame")({
		Name: "EquippedPets",
		Size: new UDim2(1, -32, 0, 88),
		Position: UDim2.fromOffset(16, 84),
		BackgroundTransparency: 1,
		0: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			Padding: new UDim(0, 9),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		1: equippedCards,
	});
	const otherDivider = create("Frame")({
		Name: "OtherPetsDivider",
		Size: new UDim2(1, -34, 0, 24),
		Position: UDim2.fromOffset(17, 179),
		BackgroundTransparency: 1,
		0: create("Frame")({
			Size: new UDim2(1, 0, 0, 2),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(220, 225, 235),
			BorderSizePixel: 0,
		}),
		1: create("TextLabel")({
			Size: UDim2.fromOffset(150, 24),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: WHITE,
			BorderSizePixel: 0,
			Text: "Other Pets",
			TextSize: 18,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(120, 130, 150),
		}),
	});
	const inventory = create("ScrollingFrame")({
		Name: "OtherPetsGrid",
		Size: new UDim2(1, -28, 0, 284),
		Position: UDim2.fromOffset(14, 207),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ScrollBarThickness: 7,
		ScrollBarImageColor3: Color3.fromRGB(155, 165, 185),
		CanvasSize: UDim2.fromOffset(0, 0),
		AutomaticCanvasSize: Enum.AutomaticSize.Y,
		ScrollingDirection: Enum.ScrollingDirection.Y,
		ClipsDescendants: true,
		0: create("UIPadding")({
			PaddingTop: new UDim(0, 5), PaddingBottom: new UDim(0, 8),
			PaddingLeft: new UDim(0, 6), PaddingRight: new UDim(0, 6),
		}),
		1: create("UIGridLayout")({
			CellSize: UDim2.fromOffset(86, 86),
			CellPadding: UDim2.fromOffset(8, 8),
			FillDirection: Enum.FillDirection.Horizontal,
			FillDirectionMaxCells: 7,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		2: otherCards,
		3: create("TextLabel")({
			Name: "EmptyPets",
			Size: UDim2.fromScale(1, 0.25),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Visible: () => visibleOtherIds().size() === 0,
			Text: () => otherPets().size() === 0 ? "No other pets yet" : "No pets match this filter",
			TextSize: 21,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(140, 148, 165),
		}),
	});

	const selectedName = () => {
		const current = selected();
		return current ? getPet(current.PetId)?.Name ?? current.PetId : "";
	};
	const selectedRarity = () => {
		const current = selected();
		const definition = current ? getPet(current.PetId) : undefined;
		return definition ? titleCase(definition.Rarity) : "";
	};
	const selectedRarityColor = () => {
		const current = selected();
		const definition = current ? getPet(current.PetId) : undefined;
		return definition ? Theme.rarity[definition.Rarity] : WHITE;
	};
	const selectedBackground = () => {
		const current = selected();
		if (!current) return BLUE_PANEL;
		if (current.Variant === "Gold") return Theme.petCard.gold;
		if (current.Variant === "Rainbow") return Theme.gradients.rainbow;
		return rarityGradient(selectedRarityColor());
	};
	const selectedExist = () => {
		existVersion();
		const current = selected();
		if (!current) return "...";
		const count = existCache.get(existKey(current))?.count;
		return count !== undefined ? formatCompact(count) : "...";
	};

	const previewViewport = PetViewport({
		name: "SelectedPetViewport",
		size: UDim2.fromOffset(155, 155),
		position: UDim2.fromOffset(57, 82),
		backgroundColor: Color3.fromRGB(55, 145, 235),
		cornerRadius: 18,
	});
	effect(() => {
		const current = selected();
		fillViewport(previewViewport, current?.PetId, current?.Variant ?? "Normal");
	});
	const emptyPreview = create("TextLabel")({
		Name: "SelectPrompt",
		Size: new UDim2(1, -28, 0, 90),
		Position: UDim2.fromScale(0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		Text: "Select a Pet!",
		TextSize: 32,
		FontFace: Theme.fonts.display,
		TextColor3: WHITE,
		Visible: () => selected() === undefined,
		0: create("UIStroke")({ Color: BLACK, Thickness: 4, LineJoinMode: Enum.LineJoinMode.Round }),
	});
	const previewContent = create("Frame")({
		Name: "PreviewContent",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		Visible: () => selected() !== undefined,
		0: create("TextLabel")({
			Name: "PetName",
			Size: new UDim2(1, -28, 0, 34),
			Position: UDim2.fromOffset(14, 12),
			BackgroundTransparency: 1,
			Text: selectedName,
			TextSize: 26,
			FontFace: Theme.fonts.display,
			TextColor3: WHITE,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextTruncate: Enum.TextTruncate.AtEnd,
			0: create("UIStroke")({ Color: BLACK, Thickness: 3.5 }),
		}),
		1: create("TextLabel")({
			Name: "Rarity",
			Size: new UDim2(1, -28, 0, 22),
			Position: UDim2.fromOffset(14, 46),
			BackgroundTransparency: 1,
			Text: selectedRarity,
			TextSize: 17,
			FontFace: Theme.fonts.display,
			TextColor3: selectedRarityColor,
			TextXAlignment: Enum.TextXAlignment.Left,
			0: create("UIStroke")({ Color: BLACK, Thickness: 2 }),
		}),
		2: previewViewport,
		3: create("Frame")({
			Name: "VariantPills",
			Size: new UDim2(1, -20, 0, 26),
			Position: UDim2.fromOffset(10, 244),
			BackgroundTransparency: 1,
			0: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				Padding: new UDim(0, 4),
			}),
			1: makePill("RarityPill", selectedRarity, Color3.fromRGB(45, 85, 145), 70),
			2: makePill("VariantPill", () => selected()?.Variant === "Gold" ? "Golden" : selected()?.Variant === "Rainbow" ? "Rainbow" : "Normal", Color3.fromRGB(155, 105, 45), 74),
			3: makePill("ShinyPill", () => selected()?.Shiny ? "Shiny" : "", Color3.fromRGB(115, 75, 175), 58),
		}),
		4: create("Frame")({
			Name: "StatsBox",
			Size: new UDim2(1, -24, 0, 104),
			Position: UDim2.fromOffset(12, 278),
			BackgroundColor3: Color3.fromRGB(15, 20, 32),
			BackgroundTransparency: 0.45,
			BorderSizePixel: 0,
			0: create("UICorner")({ CornerRadius: new UDim(0, 14) }),
			1: create("UIStroke")({ Color: WHITE, Transparency: 0.72, Thickness: 1.2 }),
			2: create("TextLabel")({
				Size: new UDim2(1, -18, 0, 28),
				Position: UDim2.fromOffset(9, 5),
				BackgroundTransparency: 1,
				Text: () => {
					const current = selected();
					return current ? "⚡ Power: x" + string.format("%.2f", getPetMultiplier(current)) : "";
				},
				TextSize: 17,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				TextXAlignment: Enum.TextXAlignment.Left,
				0: create("UIStroke")({ Color: BLACK, Thickness: 1.5 }),
			}),
			3: create("TextLabel")({
				Size: new UDim2(1, -18, 0, 25),
				Position: UDim2.fromOffset(9, 34),
				BackgroundTransparency: 1,
				Text: () => "🌐 Exist: " + selectedExist(),
				TextSize: 16,
				FontFace: Theme.fonts.bold,
				TextColor3: WHITE,
				TextXAlignment: Enum.TextXAlignment.Left,
			}),
			4: create("TextLabel")({
				Size: new UDim2(1, -18, 0, 30),
				Position: UDim2.fromOffset(9, 64),
				BackgroundTransparency: 1,
				Text: () => {
					const current = selected();
					if (!current) return "";
					return (current.Equipped ? "✓ Equipped" : "○ Not Equipped") + (current.Locked ? "   🔒 Locked" : "");
				},
				TextSize: 14,
				FontFace: Theme.fonts.display,
				TextColor3: () => selected()?.Equipped ? Color3.fromRGB(125, 255, 145) : WHITE,
				TextXAlignment: Enum.TextXAlignment.Left,
				TextTruncate: Enum.TextTruncate.AtEnd,
			}),
		}),
		5: create("Frame")({
			Name: "PreviewActions",
			Size: new UDim2(1, -16, 0, 50),
			Position: UDim2.fromOffset(8, 416),
			BackgroundTransparency: 1,
			0: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				Padding: new UDim(0, 3),
			}),
			1: FeatureButton({
				name: "SelectedEquip",
				text: () => selected()?.Equipped ? "UNEQUIP" : "EQUIP",
				size: UDim2.fromOffset(82, 46),
				textSize: 13,
				cornerRadius: 10,
				gradient: () => selected()?.Equipped ? Theme.gradients.red : Theme.gradients.green,
				disabled: () => selected() === undefined,
				onClick: () => {
					const current = selected();
					if (current) PetController.setEquipped(current.Id, !current.Equipped);
				},
			}),
			2: FeatureButton({
				name: "SelectedLock",
				text: () => selected()?.Locked ? "UNLOCK" : "LOCK",
				size: UDim2.fromOffset(76, 46),
				textSize: 13,
				cornerRadius: 10,
				gradient: new ColorSequence(Color3.fromRGB(255, 220, 95), Color3.fromRGB(215, 145, 20)),
				disabled: () => selected() === undefined,
				onClick: () => {
					const current = selected();
					if (current) PetController.setPetLocked(current.Id, !current.Locked);
				},
			}),
			3: FeatureButton({
				name: "SelectedDelete",
				text: () => confirmKey() === "PREVIEW_DEL" ? "SURE?" : "DELETE",
				size: UDim2.fromOffset(78, 46),
				textSize: 13,
				cornerRadius: 10,
				gradient: Theme.gradients.red,
				disabled: () => selected() === undefined || selected()?.Locked === true || selected()?.Equipped === true,
				onClick: () => {
					const current = selected();
					if (!current || current.Locked || current.Equipped) return;
					if (!askConfirm("PREVIEW_DEL")) return;
					PetController.deletePets([current.Id]);
					selectedId(undefined);
				},
			}),
		}),
	});

	const bottomActions = create("Frame")({
		Name: "BottomActions",
		Size: new UDim2(1, -24, 0, 56),
		Position: UDim2.fromOffset(12, 516),
		BackgroundTransparency: 1,
		0: create("Frame")({
			Name: "EquipBestBadge",
			Size: UDim2.fromOffset(165, 20),
			Position: UDim2.fromOffset(0, -17),
			BackgroundColor3: Color3.fromRGB(55, 205, 85),
			BorderSizePixel: 0,
			ZIndex: 4,
			0: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			1: create("TextLabel")({
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: () => "TEAM x" + formatCompact(equippedPower()),
				TextSize: 12,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				ZIndex: 5,
				0: create("UIStroke")({ Color: BLACK, Thickness: 1.5 }),
			}),
		}),
		1: FeatureButton({
			name: "EquipBestToggle",
			text: () => {
				const allBestEquipped = otherPets().every((pet) => pet.Locked || pet.Equipped || getPetMultiplier(pet) <= math.min(...equipped().map((item) => getPetMultiplier(item)), math.huge));
				return allBestEquipped ? "UNEQUIP ALL" : "EQUIP BEST";
			},
			size: UDim2.fromOffset(165, 52),
			position: UDim2.fromOffset(82, 27),
			anchorPoint: new Vector2(0.5, 0.5),
			textSize: 17,
			cornerRadius: 12,
			gradient: () => {
				const allBestEquipped = otherPets().every((pet) => pet.Locked || pet.Equipped || getPetMultiplier(pet) <= math.min(...equipped().map((item) => getPetMultiplier(item)), math.huge));
				return allBestEquipped ? Theme.gradients.red : Theme.gradients.green;
			},
			onClick: () => {
				const allBestEquipped = otherPets().every((pet) => pet.Locked || pet.Equipped || getPetMultiplier(pet) <= math.min(...equipped().map((item) => getPetMultiplier(item)), math.huge));
				if (allBestEquipped) PetController.unequipAll();
				else PetController.equipBest();
			},
		}),
		2: FeatureButton({
			name: "BulkDelete",
			text: () => actionMode() === "Delete" && checkedIds().size() > 0
				? confirmKey() === "MULTI_DEL" ? "✓" : "🗑️"
				: "🗑️",
			size: UDim2.fromOffset(46, 46),
			position: UDim2.fromOffset(222, 27),
			anchorPoint: new Vector2(0.5, 0.5),
			textSize: 21,
			cornerRadius: 11,
			gradient: Theme.gradients.red,
			onClick: () => {
				if (actionMode() !== "Delete") {
					switchMode("Delete");
					return;
				}
				const ids = checkedIds();
				if (ids.size() === 0) {
					switchMode("Equip");
					return;
				}
				if (!askConfirm("MULTI_DEL")) return;
				PetController.deletePets(ids);
				switchMode("Equip");
			},
		}),
		3: FeatureButton({
			name: "SortPets",
			text: () => "↕",
			size: UDim2.fromOffset(46, 46),
			position: UDim2.fromOffset(274, 27),
			anchorPoint: new Vector2(0.5, 0.5),
			textSize: 26,
			cornerRadius: 11,
			gradient: new ColorSequence(Color3.fromRGB(85, 190, 255), Color3.fromRGB(30, 115, 220)),
			onClick: () => sortMode(SORT_MODES[(SORT_MODES.indexOf(sortMode()) + 1) % SORT_MODES.size()]),
		}),
		4: FeatureButton({
			name: "LockPets",
			text: () => actionMode() === "Lock" ? "✓" : "🔒",
			size: UDim2.fromOffset(46, 46),
			position: UDim2.fromOffset(326, 27),
			anchorPoint: new Vector2(0.5, 0.5),
			textSize: 21,
			cornerRadius: 11,
			gradient: new ColorSequence(Color3.fromRGB(255, 220, 95), Color3.fromRGB(215, 145, 20)),
			onClick: () => switchMode("Lock"),
		}),
		5: create("Frame")({
			Name: "EquippedCounter",
			Size: UDim2.fromOffset(88, 42),
			Position: UDim2.fromOffset(438, 27),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(225, 240, 255),
			BorderSizePixel: 0,
			0: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
			1: create("UIStroke")({ Color: OUTLINE, Thickness: 2 }),
			2: create("TextLabel")({
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: () => "👤 " + equipped().size() + "/" + equippedLimit(),
				TextSize: 15,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(45, 85, 145),
			}),
		}),
		6: create("Frame")({
			Name: "StorageCounter",
			Size: UDim2.fromOffset(88, 42),
			Position: UDim2.fromOffset(534, 27),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(235, 238, 248),
			BorderSizePixel: 0,
			0: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
			1: create("UIStroke")({ Color: OUTLINE, Thickness: 2 }),
			2: create("TextLabel")({
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: () => "📦 " + shown().size() + "/" + storageLimit(),
				TextSize: 15,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(75, 85, 115),
			}),
		}),
	});

	const leftPanel = create("Frame")({
		Name: "PetsInventoryWindow",
		Size: UDim2.fromOffset(740, 580),
		Position: UDim2.fromOffset(0, 0),
		BackgroundColor3: WHITE,
		BorderSizePixel: 0,
		ClipsDescendants: false,
		ZIndex: Theme.layers.window + 1,
		0: create("UICorner")({ CornerRadius: new UDim(0, 22) }),
		1: create("UIStroke")({ Color: OUTLINE, Thickness: 4, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
		2: create("TextLabel")({
			Name: "Title",
			Size: UDim2.fromOffset(190, 54),
			Position: UDim2.fromOffset(20, -19),
			BackgroundTransparency: 1,
			Text: "PETS",
			TextSize: 38,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(95, 195, 255),
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 10,
			0: create("UIStroke")({ Color: BLACK, Thickness: 4, LineJoinMode: Enum.LineJoinMode.Round }),
		}),
		3: searchBox,
		4: searchButton,
		5: filterButtons,
		6: closeButton,
		7: teamPower,
		8: equippedHolder,
		9: otherDivider,
		10: inventory,
		11: bottomActions,
	});

	const previewPanel = create("Frame")({
		Name: "PetPreviewPanel",
		Size: UDim2.fromOffset(270, 480),
		Position: UDim2.fromOffset(758, 50),
		BackgroundColor3: WHITE,
		BorderSizePixel: 0,
		ZIndex: Theme.layers.window + 1,
		0: create("UICorner")({ CornerRadius: new UDim(0, 22) }),
		1: create("UIGradient")({ Color: selectedBackground, Rotation: 90 }),
		2: create("UIStroke")({ Color: OUTLINE, Thickness: 4, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
		3: create("UIStroke")({ Color: WHITE, Thickness: 1, Transparency: 0.72, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
		4: emptyPreview,
		5: previewContent,
	});

	const root = create("Frame")({
		Name: "PetsPanelLayer",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Visible: open,
		Active: false,
		ZIndex: Theme.layers.window,
		0: create("Frame")({
			Name: "DimOverlay",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: BLACK,
			BackgroundTransparency: 0.52,
			BorderSizePixel: 0,
			Visible: open,
			ZIndex: Theme.layers.modalOverlay,
		}),
		1: create("Frame")({
			Name: "Panels",
			Size: UDim2.fromOffset(1028, 580),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			ZIndex: Theme.layers.window + 1,
			0: leftPanel,
			1: previewPanel,
		}),
	});

	effect(() => {
		if (open()) UiStore.setFullyOpen(true);
	});
	cleanup(() => {
		UiStore.setFullyOpen(false);
	});
	return root;
}
