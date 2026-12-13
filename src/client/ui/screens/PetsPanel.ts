import { cleanup, create, derive, effect, source, values } from "@rbxts/vide";
import { PetController } from "client/controllers/PetController";
import { Network } from "shared/network/Network";
import { OverlayController } from "client/controllers/OverlayController";
import { PetViewport } from "client/controllers/pets/PetVisuals";
import { Window } from "client/ui/components/Window";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { tween } from "client/ui/utils/tween";
import {
	PetRarity, getPet, getPetMultiplier, rarityRank,
} from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import { formatCompact } from "shared/utils/FormatNumber";

type SortMode = "Power" | "Rarity" | "Newest";
type ActionMode = "Equip" | "Lock" | "Delete";

const SORT_MODES: SortMode[] = ["Power", "Rarity", "Newest"];
const CARD = 128;
const CARD_GAP = 10;
const CARD_SIZE = UDim2.fromOffset(CARD, CARD);
const CONFIRM_SECONDS = 3;
const EXIST_TTL = 30;
const EXIST_RETRY = 4;
const EXIST_DELAY = 0.12;

const WHITE = Color3.fromRGB(255, 255, 255);
const BLACK = Color3.fromRGB(0, 0, 0);
const OUTLINE = Theme.colors.outline;
const COLOR_GOLD = Color3.fromRGB(255, 225, 95);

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

function requestExist(record: PetRecord) {
	const key = existKey(record);
	const cached = existCache.get(key);
	const ttl = cached?.count !== undefined ? EXIST_TTL : EXIST_RETRY;
	if (cached && os.clock() - cached.at < ttl) return;
	if (existPending.has(key)) return;
	existPending.add(key);
	task.spawn(() => {
		const [ok, count] = pcall(() =>
			Network.invokeServer("GetPetExist", record.PetId, record.Variant ?? "Normal", record.Shiny === true),
		);
		existPending.delete(key);
		existCache.set(key, { count: ok ? (count as number | undefined) : undefined, at: os.clock() });
	});
}

function matchesQuery(record: PetRecord, query: string): boolean {
	if (query.size() === 0) return true;
	const definition = getPet(record.PetId);
	const text = string.lower(
		(definition?.Name ?? record.PetId) + " " + (definition?.Rarity ?? "") + " " + record.Variant +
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
		// В PS99 надетые питомцы всегда закреплены в самом верху сетки
		if (a.Equipped !== b.Equipped) return a.Equipped;
		if (mode === "Rarity" && rank.get(a.Id) !== rank.get(b.Id)) return (rank.get(a.Id) ?? 0) > (rank.get(b.Id) ?? 0);
		if (mode === "Newest" && a.AcquiredAt !== b.AcquiredAt) return a.AcquiredAt > b.AcquiredAt;
		if (power.get(a.Id) !== power.get(b.Id)) return (power.get(a.Id) ?? 0) > (power.get(b.Id) ?? 0);
		return a.Id < b.Id;
	});
}

export function PetsPanel() {
	const open = UiStore.isOpen("pets");

	const shown = source<PetRecord[]>([]);
	const equippedLimit = PetController.equippedLimit;
	const storageLimit = PetController.storageLimit;
	effect(() => {
		if (!open()) return;
		shown(PetController.pets());
	});

	const query = source("");
	const sortMode = source<SortMode>("Power");
	const actionMode = source<ActionMode>("Equip");
	const checkedIds = source<string[]>([]);
	const confirmKey = source("");
	let confirmToken = 0;

	const byId = derive(() => {
		const map = new Map<string, PetRecord>();
		for (const record of shown()) map.set(record.Id, record);
		return map;
	});
	const equippedCount = derive(() => shown().filter((r) => r.Equipped).size());
	const visibleIds = derive(() => {
		const q = string.lower(query());
		const list = shown().filter((record) => matchesQuery(record, q));
		sortRecords(list, sortMode());
		return list.map((record) => record.Id);
	});

	const isChecked = (id: string) => checkedIds().includes(id);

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
		actionMode(actionMode() === target ? "Equip" : target);
	}

	// Прямой клик по карточке в стиле PS99: экипирует, лочит или помечает на удаление
	function onCardClick(id: string) {
		const record = byId().get(id);
		if (!record) return;

		const mode = actionMode();
		if (mode === "Equip") {
			PetController.setEquipped(id, !record.Equipped);
			return;
		}
		if (mode === "Lock") {
			PetController.setPetLocked(id, !record.Locked);
			return;
		}
		if (mode === "Delete") {
			if (record.Locked || record.Equipped) return;
			const current = checkedIds();
			checkedIds(current.includes(id) ? current.filter((other) => other !== id) : [...current, id]);
		}
	}

	// ---- Pet Card (PS99 Style) ---------------------------------------------
	function Card(id: string, index: () => number) {
		const record = () => byId().get(id);
		const definition = () => {
			const current = record();
			return current ? getPet(current.PetId) : undefined;
		};
		const rarityColor = (): Color3 => {
			const def = definition();
			return def ? Theme.rarity[def.Rarity] : Theme.rarity.Common;
		};
		const background = (): ColorSequence => {
			const variant = record()?.Variant;
			if (variant === "Gold") return Theme.petCard.gold;
			if (variant === "Rainbow") return Theme.gradients.rainbow;
			return rarityGradient(rarityColor());
		};

		const hovered = source(false);
		const [cardScale] = tween(() => (hovered() ? 1.07 : isChecked(id) ? 0.94 : 1), 0.1);

		const cardAction = FeatureButton({
			name: "PetCardAction",
			size: UDim2.fromScale(1, 1),
			position: UDim2.fromScale(0.5, 0.5),
			anchorPoint: new Vector2(0.5, 0.5),
			faceTransparency: 1,
			lipHeight: 0,
			outlineThickness: 0,
			hoverScale: 1,
			pressScale: 1,
			zIndex: 10,
			content: create("Frame")({ Size: UDim2.fromScale(1, 1), BackgroundTransparency: 1 }),
			onHoverChange: (hover) => hovered(hover),
			onClick: () => onCardClick(id),
		});

		const card = create("Frame")({
			Name: "Pet",
			Size: CARD_SIZE,
			LayoutOrder: index,
			BorderSizePixel: 0,
			BackgroundColor3: WHITE,
			ZIndex: () => (hovered() ? 5 : 1),
			0: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
			1: create("UIGradient")({
				Color: background,
				Rotation: () => (record()?.Variant === "Rainbow" ? 35 : 90),
			}),
			2: create("UIStroke")({
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
				LineJoinMode: Enum.LineJoinMode.Round,
				Color: () => {
					if (isChecked(id)) return Color3.fromRGB(245, 55, 75);
					return record()?.Equipped ? Color3.fromRGB(65, 235, 95) : OUTLINE;
				},
				Thickness: () => (isChecked(id) || record()?.Equipped ? 4.5 : 3.5),
			}),
			3: create("UIScale")({ Scale: cardScale }),
			// Верхний глянцевый блик
			4: create("Frame")({
				Name: "Gloss",
				Size: new UDim2(1, -10, 0, 44),
				Position: new UDim2(0.5, 0, 0, 5),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundColor3: WHITE,
				BorderSizePixel: 0,
				ZIndex: 1,
				0: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
				1: create("UIGradient")({
					Rotation: 90,
					Transparency: new NumberSequence([new NumberSequenceKeypoint(0, 0.65), new NumberSequenceKeypoint(1, 1)]),
				}),
			}),
			// 3D-модель питомца в центре карточки
			5: PetViewport({
				name: "PetModelViewport",
				size: UDim2.fromOffset(92, 92),
				position: new UDim2(0.5, 0, 0, 8),
				anchorPoint: new Vector2(0.5, 0),
				backgroundTransparency: 1,
				zIndex: 2,
			}, record()?.PetId ?? "", record()?.Variant ?? "Normal"),
			// Множитель силы снизу (как в PS99)
			6: create("TextLabel")({
				Name: "PetMultiplier",
				Size: new UDim2(1, -12, 0, 28),
				Position: new UDim2(0.5, 0, 1, -5),
				AnchorPoint: new Vector2(0.5, 1),
				BackgroundTransparency: 1,
				Text: () => {
					const current = record();
					return current ? formatCompact(getPetMultiplier(current)) : "";
				},
				TextSize: 24,
				FontFace: Theme.fonts.display,
				TextColor3: () => (record()?.Variant === "Gold" ? COLOR_GOLD : WHITE),
				ZIndex: 4,
				0: create("UIStroke")({
					Color: BLACK,
					Thickness: 3,
					LineJoinMode: Enum.LineJoinMode.Round,
				}),
			}),
			// Зелёная галочка экипировки в левом верхнем углу
			7: create("Frame")({
				Name: "EquippedBadge",
				Size: UDim2.fromOffset(28, 28),
				Position: UDim2.fromOffset(7, 7),
				BackgroundColor3: WHITE,
				BorderSizePixel: 0,
				Visible: () => record()?.Equipped === true,
				ZIndex: 4,
				0: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				1: create("UIStroke")({ Color: BLACK, Thickness: 2.5 }),
				2: create("UIGradient")({ Color: Theme.gradients.green, Rotation: 90 }),
				3: create("TextLabel")({
					Size: UDim2.fromScale(1, 1),
					BackgroundTransparency: 1,
					Text: "✓",
					TextSize: 20,
					FontFace: Theme.fonts.display,
					TextColor3: WHITE,
					ZIndex: 5,
					0: create("UIStroke")({ Color: BLACK, Thickness: 2 }),
				}),
			}),
			// Иконка замка в правом верхнем углу
			8: create("TextLabel")({
				Name: "LockBadge",
				Size: UDim2.fromOffset(26, 26),
				Position: new UDim2(1, -6, 0, 6),
				AnchorPoint: new Vector2(1, 0),
				BackgroundTransparency: 1,
				Text: () => (record()?.Locked ? "🔒" : ""),
				TextSize: 20,
				FontFace: Theme.fonts.display,
				ZIndex: 4,
			}),
			// Иконка Shiny в левом нижнем углу
			9: create("TextLabel")({
				Name: "ShinyBadge",
				Size: UDim2.fromOffset(26, 26),
				Position: new UDim2(0, 6, 1, -6),
				AnchorPoint: new Vector2(0, 1),
				BackgroundTransparency: 1,
				Text: () => (record()?.Shiny ? "✨" : ""),
				TextSize: 20,
				FontFace: Theme.fonts.display,
				ZIndex: 4,
			}),
			// Красный оверлей выделения при массовом удалении
			10: create("Frame")({
				Name: "DeleteOverlay",
				Size: UDim2.fromScale(1, 1),
				BackgroundColor3: Color3.fromRGB(235, 45, 65),
				BackgroundTransparency: 0.45,
				BorderSizePixel: 0,
				Visible: () => isChecked(id),
				ZIndex: 3,
				0: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
				1: create("TextLabel")({
					Size: UDim2.fromScale(1, 1),
					BackgroundTransparency: 1,
					Text: "✕",
					TextSize: 52,
					FontFace: Theme.fonts.display,
					TextColor3: WHITE,
					ZIndex: 4,
					0: create("UIStroke")({ Color: BLACK, Thickness: 3.5 }),
				}),
			}),
			11: cardAction,
		});
		// Белый тултип в стиле Pet Simulator 99
		const petOverlay = OverlayController.Bind(cardAction, (overlay) => {
			const current = record();
			const def = definition();
			const color = rarityColor();
			const variant = current?.Variant ?? "Normal";
			const preset = Theme.overlay.pet;
			overlay.AddBlock("Title", def?.Name ?? "Unknown Pet", {
				textSize: preset.titleSize,
				textColor: WHITE,
				strokeThickness: 4,
				gradient: variant === "Gold" ? Theme.petCard.gold : variant === "Rainbow" ? Theme.gradients.rainbow : undefined,
			});
			overlay.AddBlock("Rarity", def ? titleCase(def.Rarity) : "Unknown", { textSize: 22, textColor: color });
			overlay.AddBlock("Variant", "", { textSize: 20, textColor: WHITE });
			overlay.AddBlock("Shiny", "", { textSize: 20, textColor: preset.shiny });
			overlay.AddBlock("Div");
			overlay.AddBlock("Power", "", { textSize: 22, textColor: preset.power });
			overlay.AddBlock("Equipped", "", { textSize: 18, textColor: preset.equipped });
			overlay.AddBlock("Unequipped", "", { textSize: 18, textColor: preset.neutral });
			overlay.AddBlock("Lock", "", { textSize: 18, textColor: preset.locked });
			overlay.AddBlock("Div");
			overlay.AddBlock("Exist", "", { textSize: 18, textColor: preset.exist });
			overlay.SetDynamicHolder("Variant", () => {
				const now = record()?.Variant;
				return now === "Gold" ? "Golden" : now === "Rainbow" ? "Rainbow" : "";
			});
			overlay.SetDynamicHolder("Shiny", () => (record()?.Shiny ? "✨ Shiny" : ""));
			overlay.SetDynamicHolder("Power", () => {
				const now = record();
				if (!now) return "";
				return "x" + string.format("%.2f", getPetMultiplier(now)) + " Click Power";
			});
			overlay.SetDynamicHolder("Equipped", () => (record()?.Equipped ? "✓ Equipped" : ""));
			overlay.SetDynamicHolder("Unequipped", () => (record() && !record()!.Equipped ? "Click to Equip" : ""));
			overlay.SetDynamicHolder("Lock", () => (record()?.Locked ? "🔒 Locked" : ""));
			overlay.SetDynamicHolder("Exist", () => {
				const now = record();
				if (!now) return "";
				const count = existCache.get(existKey(now))?.count;
				return count !== undefined ? formatCompact(count) + " Exist" : "...";
			});
			if (current) {
				task.delay(EXIST_DELAY, () => {
					if (overlay.Template) requestExist(current);
				});
			}
		});
		petOverlay.SetTheme("pet", rarityColor());
		cleanup(() => petOverlay.Destroy());
		return card;
	}
	const cards = values(visibleIds, (id, index) => Card(id, index));
	// ---- Верхняя компактная панель инструментов (PS99 Style) ----------------
	const searchBox = create("TextBox")({
		Name: "PetSearch",
		Size: UDim2.fromOffset(250, 46),
		LayoutOrder: 1,
		BackgroundColor3: Color3.fromRGB(238, 241, 250),
		BorderSizePixel: 0,
		ClearTextOnFocus: false,
		PlaceholderText: "Search...",
		PlaceholderColor3: Color3.fromRGB(135, 142, 168),
		Text: "",
		TextColor3: Color3.fromRGB(30, 34, 48),
		TextSize: 20,
		TextXAlignment: Enum.TextXAlignment.Left,
		FontFace: Theme.fonts.bold,
		0: create("UICorner")({ CornerRadius: new UDim(0, 14) }),
		1: create("UIPadding")({ PaddingLeft: new UDim(0, 14), PaddingRight: new UDim(0, 14) }),
		2: create("UIStroke")({ Color: OUTLINE, Thickness: 3, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
	}) as TextBox;
	cleanup(searchBox.GetPropertyChangedSignal("Text").Connect(() => query(searchBox.Text)));
	const toolbar = create("Frame")({
		Name: "Toolbar",
		Size: new UDim2(1, 0, 0, 50),
		LayoutOrder: 1,
		BackgroundTransparency: 1,
		0: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			Padding: new UDim(0, 8),
			VerticalAlignment: Enum.VerticalAlignment.Center,
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		1: searchBox,
		// Equip Best
		2: FeatureButton({
			name: "EquipBest",
			text: "⚡ EQUIP BEST",
			size: UDim2.fromOffset(166, 46),
			textSize: 18,
			layoutOrder: 2,
			gradient: Theme.gradients.green,
			onClick: () => PetController.equipBest(),
		}),
		// Unequip All
		3: FeatureButton({
			name: "UnequipAll",
			text: "UNEQUIP ALL",
			size: UDim2.fromOffset(146, 46),
			textSize: 17,
			layoutOrder: 3,
			gradient: Theme.gradients.blue,
			onClick: () => PetController.unequipAll(),
		}),
		// Lock Mode Toggle
		4: FeatureButton({
			name: "LockMode",
			text: () => (actionMode() === "Lock" ? "🔒 DONE" : "🔒"),
			size: () => UDim2.fromOffset(actionMode() === "Lock" ? 110 : 48, 46),
			textSize: 20,
			layoutOrder: 4,
			gradient: () => (actionMode() === "Lock" ? Theme.gradients.gold : new ColorSequence(Color3.fromRGB(255, 195, 55), Color3.fromRGB(235, 150, 20))),
			onClick: () => switchMode("Lock"),
		}),
		// Delete Mode / Confirm Delete
		5: FeatureButton({
			name: "DeleteMode",
			text: () => {
				if (actionMode() !== "Delete") return "🗑️";
				const count = checkedIds().size();
				if (count === 0) return "CANCEL";
				return confirmKey() === "MULTI_DEL" ? `SURE? (${count})` : `DEL (${count})`;
			},
			size: () => UDim2.fromOffset(actionMode() === "Delete" ? 132 : 48, 46),
			textSize: 18,
			layoutOrder: 5,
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
		// Сортировка
		6: FeatureButton({
			name: "Sort",
			text: () => "↕ " + string.upper(sortMode()),
			size: UDim2.fromOffset(118, 46),
			textSize: 16,
			layoutOrder: 6,
			gradient: new ColorSequence(Color3.fromRGB(165, 120, 245), Color3.fromRGB(125, 80, 210)),
			onClick: () => sortMode(SORT_MODES[(SORT_MODES.indexOf(sortMode()) + 1) % SORT_MODES.size()]),
		}),
	});
	// ---- Строка статуса слотов (над сеткой, как в PS99) -----------------------
	const statusHeader = create("Frame")({
		Name: "StatusHeader",
		Size: new UDim2(1, 0, 0, 26),
		LayoutOrder: 2,
		BackgroundTransparency: 1,
		0: create("TextLabel")({
			Name: "ModeHint",
			Size: new UDim2(0.6, 0, 1, 0),
			Position: UDim2.fromOffset(4, 0),
			BackgroundTransparency: 1,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextSize: 16,
			FontFace: Theme.fonts.bold,
			TextColor3: () => {
				const mode = actionMode();
				if (mode === "Delete") return Color3.fromRGB(225, 65, 80);
				if (mode === "Lock") return Color3.fromRGB(235, 165, 30);
				return Color3.fromRGB(120, 130, 160);
			},
			Text: () => {
				const mode = actionMode();
				if (mode === "Delete") return "Select pets to delete, then press DEL";
				if (mode === "Lock") return "Click any pet to lock / unlock";
				return "Click a pet to equip or unequip";
			},
		}),
		1: create("TextLabel")({
			Name: "Counters",
			Size: new UDim2(0.4, 0, 1, 0),
			Position: new UDim2(1, -4, 0, 0),
			AnchorPoint: new Vector2(1, 0),
			BackgroundTransparency: 1,
			TextXAlignment: Enum.TextXAlignment.Right,
			TextSize: 18,
			FontFace: Theme.fonts.display,
			TextColor3: WHITE,
			Text: () => `EQUIPPED ${equippedCount()}/${equippedLimit()}   •   PETS ${shown().size()}/${storageLimit()}`,
			0: create("UIStroke")({ Color: BLACK, Thickness: 2.5, LineJoinMode: Enum.LineJoinMode.Round }),
		}),
	});
	// ---- Большая сетка питомцев (PS99 Light Grid) ----------------------------
	const inventory = create("Frame")({
		Name: "PetInventoryHolder",
		Size: new UDim2(1, 0, 1, -92),
		LayoutOrder: 3,
		BackgroundColor3: Color3.fromRGB(242, 245, 252),
		BorderSizePixel: 0,
		0: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
		1: create("UIStroke")({ Color: OUTLINE, Thickness: 3.5, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
		2: create("ScrollingFrame")({
			Name: "PetInventory",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			ScrollBarThickness: 8,
			ScrollBarImageColor3: Color3.fromRGB(165, 172, 195),
			CanvasSize: UDim2.fromOffset(0, 0),
			AutomaticCanvasSize: Enum.AutomaticSize.Y,
			ScrollingDirection: Enum.ScrollingDirection.Y,
			ClipsDescendants: true,
			0: create("UIPadding")({
				PaddingTop: new UDim(0, 14), PaddingBottom: new UDim(0, 14),
				PaddingLeft: new UDim(0, 14), PaddingRight: new UDim(0, 14),
			}),
			1: create("UIGridLayout")({
				CellSize: CARD_SIZE,
				CellPadding: UDim2.fromOffset(CARD_GAP, CARD_GAP),
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				SortOrder: Enum.SortOrder.LayoutOrder,
			}),
			2: cards,
		}),
		3: create("TextLabel")({
			Name: "EmptyState",
			Size: UDim2.fromScale(0.8, 0.3),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Visible: () => visibleIds().size() === 0,
			Text: () =>
				shown().size() === 0
					? "No pets yet!\nHatch eggs next to the spawn to get your first pet."
					: "No pets match your search.",
			TextWrapped: true,
			TextSize: 26,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(115, 122, 148),
		}),
	});
	return Window({
		name: "PetsPanel",
		title: "PETS",
		size: UDim2.fromOffset(1020, 740),
		visible: open,
		onClose: () => {
			switchMode("Equip");
			UiStore.close();
		},
		instantClose: UiStore.isInstantClosing("pets"),
		children: [toolbar, statusHeader, inventory],
	});
}
