import { cleanup, create, derive, effect, source, values } from "@rbxts/vide";
import { PetController } from "client/controllers/PetController";
import { Network } from "shared/network/Network";
import { Assets } from "client/ui/theme/Assets";
import { OverlayController } from "client/controllers/OverlayController";
import { PetViewport, fillViewport } from "client/controllers/pets/PetVisuals";
import { Window } from "client/ui/components/Window";
import { SimButton } from "client/ui/components/SimButton";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import {
	MAX_EQUIPPED_PETS, equippedPetMultiplier, getPet, getPetMultiplier, rarityRank,
} from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import { formatCompact } from "shared/utils/FormatNumber";

type SortMode = "Power" | "Rarity" | "Newest";
const SORT_MODES: SortMode[] = ["Power", "Rarity", "Newest"];
const CARD_SIZE = UDim2.fromOffset(170, 176);
const CONFIRM_SECONDS = 3;

const COLOR_EQUIPPED = Color3.fromRGB(120, 245, 160);
const COLOR_LOCKED = Color3.fromRGB(255, 205, 80);
const COLOR_SELECTED = Color3.fromRGB(135, 165, 255);
const COLOR_GOLD = Color3.fromRGB(255, 215, 105);
const COLOR_RAINBOW = Color3.fromRGB(215, 170, 255);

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
		if (mode === "Rarity" && rank.get(a.Id) !== rank.get(b.Id)) return (rank.get(a.Id) ?? 0) > (rank.get(b.Id) ?? 0);
		if (mode === "Newest" && a.AcquiredAt !== b.AcquiredAt) return a.AcquiredAt > b.AcquiredAt;
		if (power.get(a.Id) !== power.get(b.Id)) return (power.get(a.Id) ?? 0) > (power.get(b.Id) ?? 0);
		return a.Id < b.Id;
	});
}

export function PetsPanel() {
	const open = UiStore.isOpen("pets");

	// Inventory is only copied while the window is open; a closed panel costs nothing.
	const shown = source<PetRecord[]>([]);
	const clicks = source(0);
	const equippedLimit = PetController.equippedLimit;
	const storageLimit = PetController.storageLimit;
	effect(() => {
		if (!open()) return;
		shown(PetController.pets());
		clicks(PetController.clicks());
	});

	const query = source("");
	const sortMode = source<SortMode>("Power");
	const multiSelect = source(false);
	const selectedId = source<string | undefined>(undefined);
	const checkedIds = source<string[]>([]);
	const confirmKey = source("");
	let confirmToken = 0;

	const byId = derive(() => {
		const map = new Map<string, PetRecord>();
		for (const record of shown()) map.set(record.Id, record);
		return map;
	});
	const selected = derive(() => {
		const id = selectedId();
		return id !== undefined ? byId().get(id) : undefined;
	});
	const equipped = derive(() => shown().filter(record => record.Equipped));
	const removableUnequippedCount = derive(() => shown().filter(record => !record.Equipped && !record.Locked).size());
	const visibleIds = derive(() => {
		const q = string.lower(query());
		const list = shown().filter(record => matchesQuery(record, q));
		sortRecords(list, sortMode());
		return list.map(record => record.Id);
	});

	const isSelected = (id: string) => selectedId() === id || checkedIds().includes(id);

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

	function clearSelection() {
		selectedId(undefined);
		checkedIds([]);
	}

	function onCardClick(id: string) {
		if (multiSelect()) {
			const current = checkedIds();
			checkedIds(current.includes(id) ? current.filter(other => other !== id) : [...current, id]);
		} else selectedId(selectedId() === id ? undefined : id);
	}

	// ---- Card --------------------------------------------------------------
	function Card(id: string, index: () => number) {
		const record = () => byId().get(id);
		const definition = () => {
			const current = record();
			return current ? getPet(current.PetId) : undefined;
		};
		const rarityColor = () => {
			const def = definition();
			return def ? Theme.rarity[def.Rarity] : Color3.fromRGB(80, 90, 130);
		};
		const card = create("Frame")({
			Name: "Pet",
			Size: CARD_SIZE,
			LayoutOrder: index,
			BorderSizePixel: 0,
			BackgroundColor3: () => {
				if (isSelected(id)) return Color3.fromRGB(92, 100, 165);
				return record()?.Equipped ? Color3.fromRGB(48, 91, 77) : Color3.fromRGB(37, 45, 70);
			},
			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cardCorner) }),
			[1]: create("UIStroke")({
				Color: () => {
					if (isSelected(id)) return COLOR_SELECTED;
					const current = record();
					if (current?.Locked) return COLOR_LOCKED;
					if (current?.Equipped) return COLOR_EQUIPPED;
					return rarityColor();
				},
				Thickness: () => (isSelected(id) || record()?.Locked || record()?.Equipped ? 4 : 2),
			}),
			[2]: create("Frame")({
				Name: "RarityAccent",
				Size: new UDim2(1, 0, 0, 8),
				BackgroundColor3: rarityColor,
				BorderSizePixel: 0,
				[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cardCorner) }),
			}),
			[3]: create("TextLabel")({
				Name: "PetEmoji",
				Size: new UDim2(1, -12, 0, 58),
				Position: UDim2.fromOffset(6, 12),
				BackgroundTransparency: 1,
				Text: () => definition()?.Emoji ?? "?",
				TextSize: 42,
				FontFace: Theme.fonts.display,
			}),
			[4]: create("TextLabel")({
				Name: "Badges",
				Size: new UDim2(1, -12, 0, 22),
				Position: UDim2.fromOffset(6, 12),
				BackgroundTransparency: 1,
				TextXAlignment: Enum.TextXAlignment.Left,
				Text: () => (record()?.Locked ? "🔒" : ""),
				TextSize: 18,
				FontFace: Theme.fonts.display,
			}),
			[5]: create("TextLabel")({
				Name: "ShinyBadge",
				Size: new UDim2(1, -12, 0, 22),
				Position: UDim2.fromOffset(6, 12),
				BackgroundTransparency: 1,
				TextXAlignment: Enum.TextXAlignment.Right,
				Text: () => (record()?.Shiny ? "✨" : ""),
				TextSize: 18,
				FontFace: Theme.fonts.display,
			}),
			[6]: create("TextLabel")({
				Name: "PetName",
				Size: new UDim2(1, -12, 0, 30),
				Position: UDim2.fromOffset(6, 72),
				BackgroundTransparency: 1,
				Text: () => definition()?.Name ?? "Unknown Pet",
				TextSize: 19,
				TextTruncate: Enum.TextTruncate.AtEnd,
				FontFace: Theme.fonts.display,
				TextColor3: () => {
					const variant = record()?.Variant;
					return variant === "Rainbow" ? COLOR_RAINBOW : variant === "Gold" ? COLOR_GOLD : Color3.fromRGB(255, 255, 255);
				},
				[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
			}),
			[7]: create("TextLabel")({
				Name: "PetMultiplier",
				Size: new UDim2(1, -12, 0, 24),
				Position: UDim2.fromOffset(6, 104),
				BackgroundTransparency: 1,
				Text: () => {
					const current = record();
					return current ? "x" + string.format("%.2f", getPetMultiplier(current)) : "";
				},
				TextSize: 20,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 225, 125),
				[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
			}),
			[8]: create("TextLabel")({
				Name: "PetStatus",
				Size: new UDim2(1, -12, 0, 24),
				Position: UDim2.fromOffset(6, 136),
				BackgroundTransparency: 1,
				Text: () => {
					const current = record();
					const def = definition();
					if (!current || !def) return "";
					if (current.Equipped) return "EQUIPPED";
					return current.Variant !== "Normal" ? string.upper(current.Variant) : string.upper(def.Rarity);
				},
				TextSize: 14,
				FontFace: Theme.fonts.bold,
				TextColor3: () => (record()?.Equipped ? Color3.fromRGB(145, 255, 175) : Color3.fromRGB(205, 215, 245)),
			}),
			[9]: FeatureButton({
				name: "PetCardAction",
				size: UDim2.fromScale(1, 1),
				position: UDim2.fromScale(0.5, 0.5),
				anchorPoint: new Vector2(0.5, 0.5),
				faceTransparency: 1,
				lipHeight: 0,
				outlineThickness: 0,
				hoverScale: 1,
				pressScale: 1,
				content: create("Frame")({ Size: UDim2.fromScale(1, 1), BackgroundTransparency: 1 }),
				onClick: () => {
					onCardClick(id);
					OverlayController.Create(card).Show();
				},
			}),
		});

		OverlayController.Bind(card, overlay => {
			overlay.AddBlock("Title", "", {
				textSize: 28,
				font: Enum.Font.GothamBlack,
			});
			overlay.AddBlock("Rarity", "", { textSize: 18, bold: true });
			overlay.AddBlock("Variant", "", { textSize: 16, bold: true });
			overlay.AddBlock("Div");
			overlay.AddIconTextBlock("Multiplier", "", Assets.clickButton, {
				textSize: 21,
				textColor: Color3.fromRGB(30, 34, 48),
				font: Enum.Font.GothamBold,
				iconSize: 24,
			});
			overlay.AddBlock("Exist", "", { textSize: 16, bold: true, textColor: Color3.fromRGB(80, 90, 110) });
			overlay.AddBlock("Status", "", { textSize: 13 });
			overlay.SetDynamicHolder("Title", () => {
				const current = record();
				const def = definition();
				return current && def
					? (current.Shiny ? "✨ " : "") + (current.Variant !== "Normal" ? current.Variant + " " : "") + def.Name
					: "Unknown Pet";
			});
			overlay.SetDynamicHolder("Rarity", () => definition() ? string.upper(definition()!.Rarity) : "UNKNOWN");
			overlay.SetDynamicHolder("Variant", () => {
				const current = record();
				if (!current) return "";
				const parts: string[] = [];
				if (current.Variant !== "Normal") parts.push(string.upper(current.Variant ?? "NORMAL"));
				if (current.Shiny) parts.push("SHINY");
				return parts.size() > 0 ? parts.join(" ") : "NORMAL";
			});
			overlay.SetDynamicHolder("Multiplier", () => {
				const current = record();
				return current ? "x" + string.format("%.2f", getPetMultiplier(current)) + " CLICK POWER" : "";
			});
			const currentPet = record();
			const existCount = currentPet
				? Network.invokeServer("GetPetExist", currentPet.PetId, currentPet.Variant ?? "Normal", currentPet.Shiny === true)
				: undefined;
			overlay.SetDynamicHolder("Exist", () => existCount !== undefined ? "EXIST: " + formatCompact(existCount) : "EXIST: —");
			overlay.SetDynamicHolder("Status", () => {
				const current = record();
				if (!current) return "";
				return (current.Equipped ? "EQUIPPED" : "NOT EQUIPPED") + "  •  " + (current.Locked ? "LOCKED" : "UNLOCKED");
			});
		}, {
			theme: "pet",
			accentColor: (() => {
				const current = record();
				const def = definition();
				if (current?.Variant === "Rainbow") return Color3.fromRGB(178, 105, 245);
				if (current?.Variant === "Gold" || current?.Shiny) return Color3.fromRGB(245, 180, 55);
				return def ? Theme.rarity[def.Rarity] : Color3.fromRGB(155, 165, 185);
			})(),
			accentGradient: record()?.Variant === "Rainbow"
				? new ColorSequence([
					new ColorSequenceKeypoint(0, Color3.fromRGB(255, 85, 110)),
					new ColorSequenceKeypoint(0.2, Color3.fromRGB(255, 200, 80)),
					new ColorSequenceKeypoint(0.4, Color3.fromRGB(130, 235, 115)),
					new ColorSequenceKeypoint(0.6, Color3.fromRGB(75, 205, 255)),
					new ColorSequenceKeypoint(0.8, Color3.fromRGB(145, 110, 255)),
					new ColorSequenceKeypoint(1, Color3.fromRGB(255, 95, 205)),
				])
				: undefined,
		});
		return card;
	}

	const cards = values(visibleIds, (id, index) => Card(id, index));

	// ---- Header ------------------------------------------------------------
	const searchBox = create("TextBox")({
		Name: "PetSearch",
		Size: new UDim2(0, 280, 0, 42),
		Position: new UDim2(1, -8, 0.5, 0),
		AnchorPoint: new Vector2(1, 0.5),
		BackgroundColor3: Color3.fromRGB(34, 39, 76),
		BorderSizePixel: 0,
		ClearTextOnFocus: false,
		PlaceholderText: "Search pets...",
		PlaceholderColor3: Color3.fromRGB(165, 175, 210),
		Text: "",
		TextColor3: Color3.fromRGB(255, 255, 255),
		TextSize: 20,
		FontFace: Theme.fonts.bold,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
		[1]: create("UIPadding")({ PaddingLeft: new UDim(0, 12), PaddingRight: new UDim(0, 12) }),
	}) as TextBox;
	cleanup(searchBox.GetPropertyChangedSignal("Text").Connect(() => query(searchBox.Text)));

	const teamSlots = create("ScrollingFrame")({
		Name: "TeamSlots",
		Size: new UDim2(0, 440, 0, 48),
		CanvasSize: UDim2.fromOffset(0, 0),
		AutomaticCanvasSize: Enum.AutomaticSize.X,
		ScrollingDirection: Enum.ScrollingDirection.X,
		ScrollBarThickness: 5,
		ScrollBarImageColor3: Color3.fromRGB(145, 150, 195),
		Position: UDim2.fromOffset(300, 3),
		BackgroundTransparency: 1,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			Padding: new UDim(0, 8),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		...(() => {
			const slots: Record<number, Instance> = {};
			for (let i = 0; i < MAX_EQUIPPED_PETS; i++) {
				const slotIndex = i;
				slots[i + 1] = FeatureButton({
					name: "TeamSlot" + i,
					size: UDim2.fromOffset(48, 48),
					layoutOrder: i,
					visible: () => slotIndex < equippedLimit(),
					text: () => (equipped()[slotIndex] ? getPet(equipped()[slotIndex].PetId)?.Emoji ?? "?" : "+"),
					textSize: 28,
					gradient: () => equipped()[slotIndex]
						? new ColorSequence(Color3.fromRGB(70, 145, 105), Color3.fromRGB(35, 90, 65))
						: new ColorSequence(Color3.fromRGB(75, 90, 130), Color3.fromRGB(37, 45, 70)),
					cornerRadius: 12,
					outlineColor: () => equipped()[slotIndex] ? COLOR_EQUIPPED : Color3.fromRGB(25, 30, 55),
					outlineThickness: 3,
					onClick: () => {
						const record = equipped()[slotIndex];
						if (record) PetController.setEquipped(record.Id, false);
					},
				});
			}
			return slots;
		})(),
	});

	const header = create("Frame")({
		Name: "InventoryHeader",
		Size: new UDim2(1, 0, 0, 54),
		LayoutOrder: 1,
		BackgroundTransparency: 1,
		[0]: create("TextLabel")({
			Name: "TeamCount",
			Size: UDim2.fromOffset(290, 54),
			BackgroundTransparency: 1,
			Text: () => "YOUR TEAM  " + equipped().size() + "/" + equippedLimit(),
			TextXAlignment: Enum.TextXAlignment.Left,
			TextSize: 28,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(225, 230, 245),
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
		}),
		[1]: teamSlots,
		[2]: searchBox,
	});

	const summary = create("TextLabel")({
		Name: "InventorySummary",
		Size: new UDim2(1, 0, 0, 30),
		LayoutOrder: 2,
		BackgroundTransparency: 1,
		Text: () => {
			let locked = 0;
			for (const record of shown()) if (record.Locked) locked++;
			const message = PetController.resultMessage();
			return (
				"PETS  " + shown().size() + "/" + storageLimit() + "   •   LOCKED " + locked +
				"   •   CLICK BONUS x" + string.format("%.2f", equippedPetMultiplier(shown())) +
				"   •   " + formatCompact(clicks()) + " CLICKS" + (message !== "" ? "   •   " + message : "")
			);
		},
		TextSize: 18,
		FontFace: Theme.fonts.bold,
		TextColor3: Color3.fromRGB(215, 222, 250),
		TextXAlignment: Enum.TextXAlignment.Left,
		TextTruncate: Enum.TextTruncate.AtEnd,
		[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 1.5 }),
	});

	// ---- Actions -----------------------------------------------------------
	const checkedKey = () => checkedIds().join(",");
	const actions = create("Frame")({
		Name: "TeamActions",
		Size: new UDim2(1, 0, 0, 48),
		LayoutOrder: 3,
		BackgroundTransparency: 1,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			Padding: new UDim(0, 8),
			VerticalAlignment: Enum.VerticalAlignment.Center,
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		[1]: SimButton({
			name: "EquipBest", text: "EQUIP BEST", size: UDim2.fromOffset(140, 44), textSize: 18, layoutOrder: 1,
			color: Color3.fromRGB(65, 190, 110), onClick: () => PetController.equipBest(),
		}),
		[2]: SimButton({
			name: "UnequipAll", text: "UNEQUIP ALL", size: UDim2.fromOffset(140, 44), textSize: 18, layoutOrder: 2,
			color: Color3.fromRGB(210, 95, 95), onClick: () => PetController.unequipAll(),
		}),
		[3]: SimButton({
			name: "Sort", text: () => "SORT: " + string.upper(sortMode()), size: UDim2.fromOffset(155, 44), textSize: 17, layoutOrder: 3,
			color: Color3.fromRGB(150, 110, 215),
			onClick: () => sortMode(SORT_MODES[(SORT_MODES.indexOf(sortMode()) + 1) % SORT_MODES.size()]),
		}),
		[4]: SimButton({
			name: "MultiSelect", text: () => (multiSelect() ? "CANCEL SELECT" : "MULTI SELECT"),
			size: UDim2.fromOffset(165, 44), textSize: 16, layoutOrder: 4, color: Color3.fromRGB(80, 135, 220),
			onClick: () => {
				multiSelect(!multiSelect());
				clearSelection();
			},
		}),
		[5]: SimButton({
			name: "DeleteChecked",
			text: () => (checkedIds().size() > 0 && confirmKey() === checkedKey() ? "CONFIRM (" : "DELETE (") + checkedIds().size() + ")",
			size: UDim2.fromOffset(150, 44), textSize: 16, layoutOrder: 5, color: Color3.fromRGB(205, 75, 85),
			visible: () => multiSelect(),
			disabled: () => checkedIds().size() === 0,
			onClick: () => {
				if (!askConfirm(checkedKey())) return;
				PetController.deletePets(checkedIds());
				checkedIds([]);
			},
		}),
		[6]: SimButton({
			name: "DeleteUnequipped",
			text: () => confirmKey() === "DELETE_UNEQUIPPED"
				? "CONFIRM (" + removableUnequippedCount() + ")"
				: "DELETE UNEQUIPPED",
			size: UDim2.fromOffset(190, 44), textSize: 15, layoutOrder: 6, color: Color3.fromRGB(185, 65, 75),
			disabled: () => removableUnequippedCount() === 0,
			onClick: () => {
				if (!askConfirm("DELETE_UNEQUIPPED")) return;
				PetController.deleteUnequippedPets();
				clearSelection();
			},
		}),
	});

	// ---- Selected pet ------------------------------------------------------
	const previewViewport = PetViewport({
		name: "PetPreviewViewport",
		size: UDim2.fromOffset(96, 82),
		backgroundColor: Color3.fromRGB(28, 34, 65),
	});
	effect(() => {
		const record = selected();
		fillViewport(previewViewport, record?.PetId, record?.Variant ?? "Normal");
	});

	const selectedText = create("TextLabel")({
		Name: "SelectedPetDetails",
		Size: new UDim2(1, -108, 1, 0),
		Position: UDim2.fromOffset(108, 0),
		BackgroundTransparency: 1,
		TextXAlignment: Enum.TextXAlignment.Left,
		TextYAlignment: Enum.TextYAlignment.Center,
		TextWrapped: true,
		TextSize: 17,
		FontFace: Theme.fonts.bold,
		TextColor3: Color3.fromRGB(240, 243, 255),
		Text: () => {
			const record = selected();
			if (!record) return multiSelect() ? "Tap pets to select them, then delete." : "Select a pet to preview it.";
			const def = getPet(record.PetId);
			if (!def) return "Unknown pet";
			const power = getPetMultiplier(record);
			return (
				def.Emoji + "  " + (record.Variant !== "Normal" ? record.Variant + " " : "") + (record.Shiny ? "Shiny " : "") + def.Name +
				"\n" + def.Rarity + " • x" + string.format("%.2f", power) + " • +" + string.format("%.2f", math.max(0, power - 1)) + " click bonus" +
				"\n" + (record.Equipped ? "Equipped" : "Not equipped") + " • " + (record.Locked ? "Locked" : "Unlocked")
			);
		},
	});

	const canEditSelected = () => selected() !== undefined;
	const detailRow = create("Frame")({
		Name: "PetDetails",
		Size: new UDim2(1, 0, 0, 82),
		LayoutOrder: 4,
		BackgroundTransparency: 1,
		[0]: create("Frame")({
			Name: "SelectedPetPreview",
			Size: new UDim2(1, -470, 0, 82),
			BackgroundTransparency: 1,
			[0]: previewViewport,
			[1]: selectedText,
		}),
		[1]: create("Frame")({
			Name: "SelectedActions",
			Size: new UDim2(0, 455, 0, 82),
			Position: new UDim2(1, 0, 0, 0),
			AnchorPoint: new Vector2(1, 0),
			BackgroundTransparency: 1,
			[0]: SimButton({
				name: "EquipSelected", text: () => (selected()?.Equipped ? "UNEQUIP" : "EQUIP"),
				size: UDim2.fromOffset(105, 48), position: UDim2.fromOffset(0, 7), textSize: 17, color: Color3.fromRGB(65, 170, 110),
				disabled: () => !canEditSelected(),
				onClick: () => {
					const record = selected();
					if (record) PetController.setEquipped(record.Id, !record.Equipped);
				},
			}),
			[1]: SimButton({
				name: "LockSelected", text: () => (selected()?.Locked ? "UNLOCK" : "LOCK"),
				size: UDim2.fromOffset(105, 48), position: UDim2.fromOffset(113, 7), textSize: 17, color: Color3.fromRGB(210, 160, 65),
				disabled: () => !canEditSelected(),
				onClick: () => {
					const record = selected();
					if (record) PetController.setPetLocked(record.Id, !record.Locked);
				},
			}),
			[2]: SimButton({
				name: "DeleteSelected", text: () => (selectedId() !== undefined && confirmKey() === selectedId() ? "SURE?" : "DELETE"),
				size: UDim2.fromOffset(105, 48), position: UDim2.fromOffset(226, 7), textSize: 17, color: Color3.fromRGB(205, 75, 85),
				disabled: () => {
					const record = selected();
					return record === undefined || record.Locked || record.Equipped;
				},
				onClick: () => {
					const record = selected();
					if (!record || !askConfirm(record.Id)) return;
					PetController.deletePets([record.Id]);
					selectedId(undefined);
				},
			}),
			[3]: SimButton({
				name: "ClearSelection", text: "CLEAR",
				size: UDim2.fromOffset(105, 48), position: UDim2.fromOffset(339, 7), textSize: 17, color: Color3.fromRGB(85, 105, 150),
				disabled: () => selectedId() === undefined && checkedIds().size() === 0,
				onClick: clearSelection,
			}),
		}),
	});

	// ---- Inventory grid ----------------------------------------------------
	const inventory = create("Frame")({
		Name: "PetInventoryHolder",
		Size: new UDim2(1, 0, 1, -262),
		LayoutOrder: 5,
		BackgroundColor3: Color3.fromRGB(25, 29, 59),
		BorderSizePixel: 0,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cardCorner) }),
		[1]: create("ScrollingFrame")({
			Name: "PetInventory",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			ScrollBarThickness: 8,
			ScrollBarImageColor3: Color3.fromRGB(145, 150, 195),
			CanvasSize: UDim2.fromOffset(0, 0),
			AutomaticCanvasSize: Enum.AutomaticSize.Y,
			ScrollingDirection: Enum.ScrollingDirection.Y,
			[0]: create("UIPadding")({
				PaddingTop: new UDim(0, 12), PaddingBottom: new UDim(0, 12),
				PaddingLeft: new UDim(0, 12), PaddingRight: new UDim(0, 12),
			}),
			[1]: create("UIGridLayout")({
				CellSize: CARD_SIZE,
				CellPadding: UDim2.fromOffset(10, 10),
				SortOrder: Enum.SortOrder.LayoutOrder,
			}),
			[2]: cards,
		}),
		[2]: create("TextLabel")({
			Name: "EmptyState",
			Size: UDim2.fromScale(0.8, 0.3),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Visible: () => visibleIds().size() === 0,
			Text: () =>
				shown().size() === 0
					? "No pets yet.\nHatch eggs next to the spawn to get your first pet!"
					: "No pets match your search.",
			TextWrapped: true,
			TextSize: 24,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(190, 198, 230),
		}),
	});

	return Window({
		name: "PetsPanel",
		title: "PET INVENTORY",
		size: UDim2.fromOffset(1040, 780),
		visible: open,
		onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("pets"),
		children: [header, summary, actions, detailRow, inventory],
	});
}
