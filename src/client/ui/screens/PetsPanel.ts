import { cleanup, create, derive, effect, source, values } from "@rbxts/vide";
import { PetController } from "client/controllers/PetController";
import { Network } from "shared/network/Network";
import { OverlayController } from "client/controllers/OverlayController";
import { fillViewport, PetViewport } from "client/controllers/pets/PetVisuals";
import { ShineEffect } from "client/ui/utils/ShineEffect";
import { Rainbow } from "client/ui/utils/Rainbow";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Window } from "client/ui/components/Window";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { Assets } from "client/ui/theme/Assets";
import {
	bestPetIds, equippedPetMultiplier, getPet, getPetMultiplier, rarityRank,
} from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import { formatCompact } from "shared/utils/FormatNumber";

type SortMode = "Power" | "Rarity" | "Newest";
type QuickFilter = "All" | "Locked" | "Shiny";
type ActionMode = "Equip" | "Lock" | "Delete";

const SORT_MODES: SortMode[] = ["Power", "Rarity", "Newest"];
const WHITE = Color3.fromRGB(255, 255, 255);
const BLACK = Color3.fromRGB(0, 0, 0);

const GOLD_GRADIENT = new ColorSequence([
	new ColorSequenceKeypoint(0, Color3.fromRGB(255, 250, 190)),
	new ColorSequenceKeypoint(0.5, Color3.fromRGB(255, 218, 105)),
	new ColorSequenceKeypoint(1, Color3.fromRGB(235, 155, 45)),
]);

const PET_CARD = {
	size: 128,
	gap: 10,
	stroke: 3,
	strokeSelected: 5,
	selected: Color3.fromRGB(255, 255, 255),
	equipped: Color3.fromRGB(92, 222, 106),
	panel: Color3.fromRGB(26, 30, 68),
	panelDark: Color3.fromRGB(19, 22, 52),
	gold: GOLD_GRADIENT,
};

const OUTLINE = Theme.colors.outline;
const BLUE_PANEL = new ColorSequence(Color3.fromRGB(55, 165, 255), Color3.fromRGB(25, 115, 230));
const CONFIRM_SECONDS = 3;
const EXIST_TTL = 30;
const EXIST_RETRY = 4;
const EXIST_DELAY = 0.12;

function rarityGradient(color: Color3): ColorSequence {
	return new ColorSequence([
		new ColorSequenceKeypoint(0, color.Lerp(WHITE, 0.78)),
		new ColorSequenceKeypoint(0.48, color.Lerp(WHITE, 0.48)),
		new ColorSequenceKeypoint(1, color.Lerp(WHITE, 0.16)),
	]);
}

const SHINY_GRADIENT = new ColorSequence([
	new ColorSequenceKeypoint(0, Color3.fromRGB(245, 255, 255)),
	new ColorSequenceKeypoint(0.5, Color3.fromRGB(155, 245, 255)),
	new ColorSequenceKeypoint(1, Color3.fromRGB(95, 175, 255)),
]);
const CLICKS_TEXT_GRADIENT = new ColorSequence([
	new ColorSequenceKeypoint(0, Color3.fromRGB(255, 250, 175)),
	new ColorSequenceKeypoint(0.5, Color3.fromRGB(255, 213, 95)),
	new ColorSequenceKeypoint(1, Color3.fromRGB(240, 145, 25)),
]);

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

function makeIconButton(name: string, text: string | (() => string), size: UDim2, gradient: ColorSequence | (() => ColorSequence), onClick: () => void, options?: { icon?: string; position?: UDim2; anchorPoint?: Vector2; layoutOrder?: number; cornerRadius?: number; textSize?: number }) {
	return create("TextButton")({
		Name: name, Size: size, Position: options?.position, AnchorPoint: options?.anchorPoint, LayoutOrder: options?.layoutOrder,
		BackgroundColor3: WHITE, BorderSizePixel: 0, Text: "", AutoButtonColor: false, Activated: onClick,
		0: create("UICorner")({ CornerRadius: new UDim(0, options?.cornerRadius ?? 10) }),
		1: create("UIGradient")({ Color: gradient, Rotation: 90 }),
		2: create("UIStroke")({ Color: OUTLINE, Thickness: 2.5, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
		3: options?.icon ? create("ImageLabel")({ Name: "Icon", Size: UDim2.fromOffset(23, 23), Position: UDim2.fromScale(0.5, 0.5), AnchorPoint: new Vector2(0.5, 0.5), BackgroundTransparency: 1, Image: options.icon, ImageColor3: WHITE, ScaleType: Enum.ScaleType.Fit }) : create("TextLabel")({ Size: UDim2.fromScale(1, 1), BackgroundTransparency: 1, Text: text, TextSize: options?.textSize ?? 21, FontFace: Theme.fonts.display, TextColor3: WHITE, 0: create("UIStroke")({ Color: BLACK, Thickness: 2, LineJoinMode: Enum.LineJoinMode.Round }) }),
	});
}
function makePill(name: string, text: string | (() => string), color: Color3 | (() => Color3), width: number, visible?: () => boolean, gradient?: ColorSequence) {
	const resolveColor = () => typeIs(color, "function") ? color() : color;
	return create("Frame")({
		Name: name,
		Size: UDim2.fromOffset(width, 25),
		BackgroundColor3: WHITE,
		BorderSizePixel: 0,
		Visible: visible,
		0: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		1: create("UIGradient")({ Color: () => gradient ?? new ColorSequence(resolveColor().Lerp(WHITE, 0.18), resolveColor()), Rotation: 90 }),
		2: create("TextLabel")({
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

	const allPets = derive(() => {
		const records: PetRecord[] = [];
		for (const id of PetController.petIds()) {
			const record = PetController.getPet(id);
			if (record) records.push(record);
		}
		return records;
	});
	const equipped = derive(() => {
		const records: PetRecord[] = [];
		for (const id of PetController.equippedPetIds()) {
			const record = PetController.getPet(id);
			if (record) records.push(record);
		}
		return records;
	});
	const otherPets = derive(() => {
		const records: PetRecord[] = [];
		for (const id of PetController.inventoryPetIds()) {
			const record = PetController.getPet(id);
			if (record) records.push(record);
		}
		return records;
	});
	const equippedPower = derive(() => equippedPetMultiplier(equipped()));
	const selected = derive(() => {
		const id = selectedId();
		if (!id || !PetController.petIds().includes(id)) return undefined;
		return PetController.getPet(id);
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
	const bestAlreadyEquipped = derive(() => {
		const best = bestPetIds(allPets().filter((record) => !record.Locked), equippedLimit());
		return best.size() > 0 && best.every((id) => PetController.getPet(id)?.Equipped === true);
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
		const record = PetController.getPet(id);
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
		const record = () => PetController.getPet(id);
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
			if (variant === "Gold") return PET_CARD.gold;
			if (variant === "Rainbow") return Theme.gradients.rainbow;
			return rarityGradient(rarityColor());
		};
		const isSelected = () => selectedId() === id;
		const cardSize = equippedCard ? 104 : 112;
		const viewportSize = equippedCard ? 64 : 72;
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
			content: create("Frame")({ Size: UDim2.fromScale(1, 1), BackgroundTransparency: 1 }),
			onClick: () => onCardClick(id),
		});
		action.ZIndex = 2;
		const viewport = PetViewport({
			name: "PetModel",
			size: UDim2.fromOffset(viewportSize, viewportSize),
			position: UDim2.fromScale(0.5, 0.36),
			anchorPoint: new Vector2(0.5, 0.5),
			backgroundColor: WHITE,
			backgroundTransparency: 1,
			cornerRadius: 12,
		}, undefined);
		const petIcon = create("ImageLabel")({
			Name: "PetIcon",
			Size: UDim2.fromOffset(viewportSize, viewportSize),
			Position: UDim2.fromScale(0.5, 0.36),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: "",
			ScaleType: Enum.ScaleType.Fit,
			Visible: false,
			ZIndex: 2,
		});
		effect(() => {
			const current = record();
			const definitionIcon = current ? getPet(current.PetId)?.Icon : undefined;
			const visual = PetController.getPetVisual(id);
			petIcon.Visible = definitionIcon !== undefined && definitionIcon !== "";
			petIcon.Image = definitionIcon ?? "";
			viewport.Visible = definitionIcon === undefined || definitionIcon === "";
			fillViewport(viewport, definitionIcon ? undefined : visual?.PetId, visual?.Variant ?? "Normal", visual?.Shiny === true);
		});

		const shiny = record()?.Shiny === true;
		const shine = ShineEffect({ visible: shiny, duration: 1.65, delay: 0.15 });
		const cardOutline = create("UIStroke")({
			Color: () => isChecked(id) ? Color3.fromRGB(245, 45, 65) : isSelected() ? WHITE : equippedCard ? PET_CARD.equipped : OUTLINE,
			Thickness: () => isChecked(id) || isSelected() ? 4.5 : 3.5,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		});
		let stopRainbowOutline: (() => void) | undefined;
		effect(() => {
			if (record()?.Variant === "Rainbow") {
				if (!stopRainbowOutline) stopRainbowOutline = Rainbow.Apply(cardOutline, 0.35);
			} else if (stopRainbowOutline) {
				stopRainbowOutline();
				stopRainbowOutline = undefined;
			}
		});
		cleanup(() => stopRainbowOutline?.());
		const petNameLabel = create("TextLabel")({
			Name: "PetName",
			Size: new UDim2(1, -8, 0, 16),
			Position: new UDim2(0, 4, 1, -34),
			BackgroundTransparency: 1,
			Text: () => definition()?.Name ?? record()?.PetId ?? "",
			TextSize: equippedCard ? 12 : 13,
			FontFace: Theme.fonts.bold,
			TextColor3: WHITE,
			TextXAlignment: Enum.TextXAlignment.Center,
			TextTruncate: Enum.TextTruncate.AtEnd,
			ZIndex: 2,
			0: create("UIStroke")({ Color: BLACK, Thickness: 2, LineJoinMode: Enum.LineJoinMode.Round }),
		});
		let stopRainbowName: (() => void) | undefined;
		effect(() => {
			if (record()?.Variant === "Rainbow") {
				if (!stopRainbowName) stopRainbowName = Rainbow.Apply(petNameLabel, 0.35);
			} else if (stopRainbowName) {
				stopRainbowName();
				stopRainbowName = undefined;
			}
		});
		cleanup(() => stopRainbowName?.());
		const card = create("Frame")({
			Name: "PetCard",
			Size: UDim2.fromOffset(cardSize, cardSize),
			LayoutOrder: index,
			ClipsDescendants: true,
			BackgroundColor3: WHITE,
			BorderSizePixel: 0,
			0: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
			1: create("UIGradient")({ Color: background, Rotation: () => record()?.Variant === "Rainbow" ? 35 : 90 }),
			2: cardOutline,
			3: viewport,
			13: petIcon,
			11: shine,
			4: petNameLabel,
			5: create("TextLabel")({
				Name: "Power",
				Size: new UDim2(1, -8, 0, 16),
				Position: new UDim2(0, 4, 1, -2),
				AnchorPoint: new Vector2(0, 1),
				BackgroundTransparency: 1,
				Text: () => {
					const current = record();
					return current ? "x" + formatCompact(getPetMultiplier(current)) : "";
				},
				TextSize: equippedCard ? 14 : 15,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				TextXAlignment: Enum.TextXAlignment.Center,
				ZIndex: 2,
				0: create("UIStroke")({ Color: BLACK, Thickness: 2.5 }),
			}),
			6: create("TextLabel")({
				Name: "VariantRibbon",
				Size: UDim2.fromOffset(54, 14),
				Position: new UDim2(0.5, 0, 0, 4),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundColor3: WHITE,
				BorderSizePixel: 0,
				Visible: () => record()?.Variant === "Gold" || record()?.Variant === "Rainbow",
				Text: () => record()?.Variant === "Gold" ? "GOLD" : "RAINBOW",
				TextSize: 8,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				ZIndex: 2,
				0: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				1: create("UIGradient")({ Color: () => record()?.Variant === "Gold" ? GOLD_GRADIENT : new ColorSequence(Color3.fromRGB(205, 155, 255), Color3.fromRGB(125, 65, 205)), Rotation: 90 }),
				2: create("UIStroke")({ Color: BLACK, Thickness: 1 }),
			}),
			7: create("ImageLabel")({
				Name: "LockBadge",
				Size: UDim2.fromOffset(16, 16),
				Position: UDim2.fromOffset(4, 4),
				BackgroundTransparency: 1,
				Image: Assets.lock,
				ImageColor3: WHITE,
				ScaleType: Enum.ScaleType.Fit,
				Visible: () => record()?.Locked === true,
				ZIndex: 2,
			}),
			8: create("TextLabel")({
				Name: "EquippedCheck",
				Size: UDim2.fromOffset(18, 18),
				Position: new UDim2(1, -4, 0, 4),
				AnchorPoint: new Vector2(1, 0),
				BackgroundColor3: Color3.fromRGB(55, 205, 85),
				BorderSizePixel: 0,
				Visible: () => record()?.Equipped === true,
				Text: "✓",
				TextSize: 13,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				ZIndex: 2,
				0: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				1: create("UIStroke")({ Color: BLACK, Thickness: 1.5 }),
			}),
			12: create("TextLabel")({
				Name: "ShinyBadge", Size: UDim2.fromOffset(38, 16),
				Position: new UDim2(1, -4, 0, 22), AnchorPoint: new Vector2(1, 0),
				BackgroundTransparency: 1, Text: "SHINY", TextSize: 9,
				FontFace: Theme.fonts.display, TextColor3: WHITE,
				TextStrokeColor3: BLACK, TextStrokeTransparency: 0.25,
				0: create("UIGradient")({ Color: SHINY_GRADIENT, Rotation: 90 }),
				Visible: () => record()?.Shiny === true, ZIndex: 3,
			}),
			9: create("Frame")({
				Name: "DeleteOverlay",
				Size: UDim2.fromScale(1, 1),
				BackgroundColor3: Color3.fromRGB(235, 45, 65),
				BackgroundTransparency: 0.42,
				BorderSizePixel: 0,
				Visible: () => isChecked(id),
				ZIndex: 2,
				0: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
				1: create("TextLabel")({
					Size: UDim2.fromScale(1, 1),
					BackgroundTransparency: 1,
					Text: "✕",
					TextSize: 38,
					FontFace: Theme.fonts.display,
					TextColor3: WHITE,
					ZIndex: 2,
					0: create("UIStroke")({ Color: BLACK, Thickness: 3 }),
				}),
			}),
			10: action,
		});

		const overlay = OverlayController.Bind(action, (tooltip) => {
			const current = record();
			const def = definition();
			const variant = current?.Variant ?? "Normal";

			tooltip.AddBlock("Title", def?.Name ?? "Unknown", { textSize: 30, strokeThickness: 0, textColor: Color3.fromRGB(40, 40, 40) });
			tooltip.AddBlock("Rarity", def ? titleCase(def.Rarity) : "Unknown", { textSize: 20, strokeThickness: 3, strokeColor: Color3.fromRGB(0, 0, 0), textColor: WHITE, gradient: rarityGradient(rarityColor()) });
			tooltip.AddBlock("Variant", "", { textSize: 20, textColor: WHITE, strokeThickness: 3, strokeColor: BLACK, rainbow: variant === "Rainbow", gradient: variant === "Gold" ? GOLD_GRADIENT : undefined });
			tooltip.AddBlock("Shiny", "", { textSize: 20, textColor: WHITE, gradient: SHINY_GRADIENT, shineAnimation: current?.Shiny === true });
			tooltip.AddBlock("Div");
			tooltip.AddIconTextBlock("Power", "", Assets.baseCurrency, { textSize: 21, textColor: WHITE, font: Enum.Font.FredokaOne, gradient: CLICKS_TEXT_GRADIENT, iconSize: 25, iconSide: "Left" });
			tooltip.AddBlock("Lock", "", { textSize: 20, textColor: Color3.fromRGB(255, 200, 66), strokeThickness: 2.5 });
			tooltip.AddBlock("Div");
			tooltip.AddBlock("Exist", "", { textSize: 20, textColor: Color3.fromRGB(40, 40, 40), font: Enum.Font.FredokaOne, strokeThickness: 0 });

			tooltip.SetDynamicHolder("Variant", () => {
				const value = record()?.Variant;
				return value === "Gold" ? "Golden" : value === "Rainbow" ? "Rainbow" : "";
			});
			tooltip.SetDynamicHolder("Shiny", () => record()?.Shiny ? "Shiny" : "");
			tooltip.SetDynamicHolder("Power", () => {
				const value = record();
				return value ? "x" + formatCompact(getPetMultiplier(value)) : "";
			});
			tooltip.SetDynamicHolder("Lock", () => record()?.Locked ? "Locked" : "");
			tooltip.SetDynamicHolder("Exist", () => {
				const value = record();
				if (!value) return "";
				const count = existCache.get(existKey(value))?.count;
				return count !== undefined ? formatCompact(count) + " Exist" : "???";
			});
			if (current) task.delay(EXIST_DELAY, () => { if (tooltip.Template) requestExist(current, () => tooltip.RefreshHolder("Exist")); });
		});
		overlay.SetBackgroundColor(Color3.fromRGB(255, 255, 255));
		overlay.SetBackgroundGradient(Color3.fromRGB(222, 228, 244));
		overlay.SetShadowEnabled(false);
		overlay.SetTextOutlineColor(Color3.fromRGB(0, 0, 0));
		overlay.SetRarityColor(rarityColor());
		cleanup(() => overlay.Destroy());
		return card;
	}

	// Keep inventory cards (and their ViewportFrame models / animation effects) unmounted while the window is closed.
	const equippedCards = values(derive(() => open() ? PetController.equippedPetIds() : []), (id, index) => Card(id, index, true));
	const emptyEquippedSlots = values(
		derive(() => {
			const slots: number[] = [];
			const emptyCount = math.max(0, equippedLimit() - equipped().size());
			for (let index = 0; index < emptyCount; index++) slots.push(equipped().size() + index);
			return slots;
		}),
		(slot) => create("Frame")({
			Name: "EmptyEquippedSlot",
			Size: UDim2.fromOffset(104, 104),
			LayoutOrder: slot,
			BackgroundColor3: Color3.fromRGB(228, 238, 250),
			BackgroundTransparency: 0.15,
			BorderSizePixel: 0,
			0: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
			1: create("UIStroke")({ Color: Color3.fromRGB(135, 165, 200), Transparency: 0.35, Thickness: 2 }),
			2: create("TextLabel")({
				Size: UDim2.fromScale(1, 0.62),
				Position: UDim2.fromScale(0.5, 0.4),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Text: "＋",
				TextSize: 38,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(120, 155, 195),
			}),
			3: create("TextLabel")({
				Size: new UDim2(1, 0, 0, 18),
				Position: new UDim2(0, 0, 1, -5),
				AnchorPoint: new Vector2(0, 1),
				BackgroundTransparency: 1,
				Text: "EMPTY",
				TextSize: 11,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(120, 145, 175),
			}),
		}),
	);
	const otherCards = values(derive(() => open() ? visibleOtherIds() : []), (id, index) => Card(id, index, false));

	const searchBox = create("TextBox")({
		Name: "SearchInput",
		Size: UDim2.fromOffset(194, 38),
		Position: new UDim2(1, -470, 0, 12),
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

	const searchButton = makeIconButton("SearchToggle", "⌕", UDim2.fromOffset(42, 42), Theme.gradients.blue, () => {
		const shouldShowSearch = !searchVisible();
		searchVisible(shouldShowSearch);
		if (shouldShowSearch) task.defer(() => searchBox.CaptureFocus());
		else { searchBox.ReleaseFocus(); searchBox.Text = ""; query(""); }
	}, { position: new UDim2(1, -222, 0, 10), anchorPoint: new Vector2(1, 0), cornerRadius: 11, textSize: 29 });
	const filterButtons = create("Frame")({
		Name: "QuickFilters", Size: UDim2.fromOffset(126, 42), Position: new UDim2(1, -90, 0, 10),
		AnchorPoint: new Vector2(1, 0), BackgroundTransparency: 1,
		0: create("UIListLayout")({ FillDirection: Enum.FillDirection.Horizontal, HorizontalAlignment: Enum.HorizontalAlignment.Right, VerticalAlignment: Enum.VerticalAlignment.Center, Padding: new UDim(0, 3) }),
		1: makeIconButton("FilterAll", "ALL", UDim2.fromOffset(38, 38), () => quickFilter() === "All" ? Theme.gradients.blue : new ColorSequence(Color3.fromRGB(160, 170, 190), Color3.fromRGB(105, 115, 140)), () => quickFilter("All"), { layoutOrder: 1, cornerRadius: 9, textSize: 12 }),
		2: makeIconButton("FilterLocked", "", UDim2.fromOffset(38, 38), () => quickFilter() === "Locked" ? Theme.gradients.blue : new ColorSequence(Color3.fromRGB(160, 170, 190), Color3.fromRGB(105, 115, 140)), () => quickFilter("Locked"), { icon: Assets.lock, layoutOrder: 2, cornerRadius: 9 }),
		3: makeIconButton("FilterShiny", "✦", UDim2.fromOffset(38, 38), () => quickFilter() === "Shiny" ? Theme.gradients.blue : new ColorSequence(Color3.fromRGB(160, 170, 190), Color3.fromRGB(105, 115, 140)), () => quickFilter("Shiny"), { layoutOrder: 3, cornerRadius: 9, textSize: 22 }),
	});
	const equippedTitle = create("TextLabel")({
		Name: "EquippedTitle",
		Size: UDim2.fromOffset(250, 30),
		Position: UDim2.fromOffset(22, 48),
		BackgroundTransparency: 1,
		Text: "EQUIPPED TEAM",
		TextSize: 20,
		FontFace: Theme.fonts.display,
		TextColor3: Color3.fromRGB(55, 105, 165),
		TextXAlignment: Enum.TextXAlignment.Left,
	});
	const teamPower = create("TextLabel")({
		Name: "TeamPower",
		Size: UDim2.fromOffset(330, 30),
		Position: new UDim2(1, -22, 0, 48),
		AnchorPoint: new Vector2(1, 0),
		BackgroundTransparency: 1,
		Text: () => "TEAM POWER  x" + formatCompact(equippedPower()),
		TextSize: 19,
		FontFace: Theme.fonts.display,
		TextColor3: Color3.fromRGB(55, 135, 225),
		TextXAlignment: Enum.TextXAlignment.Right,
	});
	const equippedHolder = create("Frame")({
		Name: "EquippedPets",
		Size: new UDim2(1, -40, 0, 112),
		Position: UDim2.fromOffset(20, 84),
		BackgroundTransparency: 1,
		0: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			Padding: new UDim(0, 12),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		1: equippedCards,
		2: emptyEquippedSlots,
	});
	const otherDivider = create("Frame")({
		Name: "OtherPetsDivider",
		Size: new UDim2(1, -48, 0, 28),
		Position: UDim2.fromOffset(24, 202),
		BackgroundTransparency: 1,
		0: create("Frame")({
			Size: new UDim2(1, 0, 0, 2),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(220, 225, 235),
			BorderSizePixel: 0,
		}),
		1: create("TextLabel")({
			Size: UDim2.fromOffset(170, 28),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: WHITE,
			BorderSizePixel: 0,
			Text: "INVENTORY",
			TextSize: 21,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(95, 165, 245),
		}),
	});
	const inventory = create("ScrollingFrame")({
		Name: "OtherPetsGrid",
		Size: new UDim2(1, -36, 0, 408),
		Position: UDim2.fromOffset(18, 236),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ScrollBarThickness: 8,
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
			CellSize: UDim2.fromOffset(112, 112),
			CellPadding: UDim2.fromOffset(10, 10),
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
		if (current.Variant === "Gold") return PET_CARD.gold;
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
		size: UDim2.fromScale(1, 1),
		backgroundColor: Color3.fromRGB(55, 145, 235),
		backgroundTransparency: 1,
		cornerRadius: 18,
	});
	const previewIcon = create("ImageLabel")({
		Name: "SelectedPetIcon",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		Image: "",
		ScaleType: Enum.ScaleType.Fit,
		Visible: false,
	});
	const previewVisual = create("Frame")({
		Name: "SelectedPetVisual",
		Size: UDim2.fromOffset(205, 205),
		Position: UDim2.fromOffset(67, 70),
		BackgroundTransparency: 1,
		[0]: previewViewport,
		[1]: previewIcon,
	});
	effect(() => {
		const id = selectedId();
		const current = id ? PetController.getPet(id) : undefined;
		const visual = id ? PetController.getPetVisual(id) : undefined;
		const icon = current ? getPet(current.PetId)?.Icon : undefined;
		previewIcon.Visible = icon !== undefined && icon !== "";
		previewIcon.Image = icon ?? "";
		previewViewport.Visible = icon === undefined || icon === "";
		fillViewport(previewViewport, icon ? undefined : visual?.PetId, visual?.Variant ?? "Normal", visual?.Shiny === true);
	});
	const emptyPreview = create("TextLabel")({
		Name: "SelectPrompt",
		Size: new UDim2(1, -28, 0, 90),
		Position: UDim2.fromScale(0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		Text: "Select a pet\nto view its details",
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
			TextColor3: WHITE,
			TextXAlignment: Enum.TextXAlignment.Left,
			0: create("UIGradient")({ Color: () => rarityGradient(selectedRarityColor()), Rotation: 90 }),
			1: create("UIStroke")({ Color: BLACK, Thickness: 2 }),
		}),
		2: previewVisual,
		3: create("Frame")({
			Name: "VariantPills",
			Size: new UDim2(1, -20, 0, 26),
			Position: UDim2.fromOffset(10, 280),
			BackgroundTransparency: 1,
			0: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				Padding: new UDim(0, 6),
			}),
			1: makePill(
				"VariantPill",
				() => selected()?.Variant === "Gold" ? "GOLDEN" : selected()?.Variant === "Rainbow" ? "RAINBOW" : "NORMAL",
				() => selected()?.Variant === "Gold" ? Color3.fromRGB(185, 125, 25) : selected()?.Variant === "Rainbow" ? Color3.fromRGB(125, 75, 190) : Color3.fromRGB(65, 115, 180),
				94,
				undefined,
				selected()?.Variant === "Gold" ? GOLD_GRADIENT : selected()?.Variant === "Rainbow" ? Theme.gradients.rainbow : rarityGradient(selected() ? Theme.rarity[getPet(selected()!.PetId)?.Rarity ?? "Common"] : Theme.rarity.Common),
			),
			2: makePill("ShinyPill", "✦ SHINY", Color3.fromRGB(115, 175, 205), 82, () => selected()?.Shiny === true, SHINY_GRADIENT),
			3: makePill("LockedPill", "LOCKED", Color3.fromRGB(165, 115, 35), 78, () => selected()?.Locked === true),
		}),
		4: create("Frame")({
			Name: "StatsBox",
			Size: new UDim2(1, -28, 0, 112),
			Position: UDim2.fromOffset(14, 316),
			BackgroundColor3: Color3.fromRGB(15, 20, 32),
			BackgroundTransparency: 0.45,
			BorderSizePixel: 0,
			0: create("UICorner")({ CornerRadius: new UDim(0, 14) }),
			1: create("UIStroke")({ Color: WHITE, Transparency: 0.72, Thickness: 1.2 }),
			2: create("TextLabel")({ Name: "PowerLabel", Size: new UDim2(0.5, -12, 0, 30), Position: UDim2.fromOffset(10, 5), BackgroundTransparency: 1, Text: "POWER", TextSize: 21, FontFace: Theme.fonts.display, TextColor3: WHITE, TextXAlignment: Enum.TextXAlignment.Left }),
			3: create("TextLabel")({ Name: "PowerValue", Size: new UDim2(0.5, -12, 0, 30), Position: new UDim2(0.5, 2, 0, 5), BackgroundTransparency: 1, Text: () => { const current = selected(); return current ? "x" + string.format("%.2f", getPetMultiplier(current)) : ""; }, TextSize: 21, FontFace: Theme.fonts.display, TextColor3: WHITE, TextXAlignment: Enum.TextXAlignment.Right }),
			4: create("TextLabel")({ Name: "ExistLabel", Size: new UDim2(0.5, -12, 0, 30), Position: UDim2.fromOffset(10, 38), BackgroundTransparency: 1, Text: "EXIST", TextSize: 21, FontFace: Theme.fonts.display, TextColor3: WHITE, TextXAlignment: Enum.TextXAlignment.Left }),
			5: create("TextLabel")({ Name: "ExistValue", Size: new UDim2(0.5, -12, 0, 30), Position: new UDim2(0.5, 2, 0, 38), BackgroundTransparency: 1, Text: selectedExist, TextSize: 21, FontFace: Theme.fonts.display, TextColor3: WHITE, TextXAlignment: Enum.TextXAlignment.Right }),
			6: create("TextLabel")({ Size: new UDim2(1, -20, 0, 28), Position: UDim2.fromOffset(10, 74), BackgroundTransparency: 1, Text: () => { const current = selected(); if (!current) return ""; return (current.Equipped ? "✓ EQUIPPED" : "○ NOT EQUIPPED") + (current.Locked ? "   • LOCKED" : ""); }, TextSize: 17, FontFace: Theme.fonts.display, TextColor3: () => selected()?.Equipped ? Color3.fromRGB(125, 255, 145) : WHITE, TextXAlignment: Enum.TextXAlignment.Left, TextTruncate: Enum.TextTruncate.AtEnd }),
		}),
		5: create("Frame")({
			Name: "PreviewActions",
			Size: new UDim2(1, -28, 0, 58),
			Position: UDim2.fromOffset(14, 526),
			BackgroundTransparency: 1,
			0: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				Padding: new UDim(0, 5),
			}),
			1: FeatureButton({
				name: "SelectedEquip",
				text: () => selected()?.Equipped ? "UNEQUIP" : "EQUIP",
				size: UDim2.fromOffset(98, 56),
				textSize: 17,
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
				size: UDim2.fromOffset(98, 56),
				textSize: 17,
				cornerRadius: 10,
				gradient: () => selected()?.Locked ? Theme.gradients.blue : new ColorSequence(Color3.fromRGB(255, 220, 95), Color3.fromRGB(215, 145, 20)),
				disabled: () => selected() === undefined,
				onClick: () => {
					const current = selected();
					if (current) PetController.setPetLocked(current.Id, !current.Locked);
				},
			}),
			3: FeatureButton({
				name: "SelectedDelete",
				text: () => confirmKey() === "PREVIEW_DEL" ? "SURE?" : "DELETE",
				size: UDim2.fromOffset(98, 56),
				textSize: 16,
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
		6: create("TextLabel")({
			Name: "QuickEquipHint",
			Size: new UDim2(1, -28, 0, 44),
			Position: UDim2.fromOffset(14, 466),
			BackgroundTransparency: 1,
			Text: "Tip: double-click a pet in the inventory to equip it quickly.",
			TextSize: 14,
			TextWrapped: true,
			FontFace: Theme.fonts.regular,
			TextColor3: Color3.fromRGB(235, 242, 255),
			TextXAlignment: Enum.TextXAlignment.Center,
			TextYAlignment: Enum.TextYAlignment.Center,
			0: create("UIStroke")({ Color: BLACK, Thickness: 1.3 }),
		}),
	});

	const bottomActions = create("Frame")({
		Name: "BottomActions",
		Size: UDim2.fromOffset(900, 68),
		Position: new UDim2(0.5, 0, 1, -34),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		0: FeatureButton({
			name: "EquipBestToggle",
			text: () => {
				const allBestEquipped = bestAlreadyEquipped();
				return allBestEquipped ? "UNEQUIP ALL" : "EQUIP BEST";
			},
			size: UDim2.fromOffset(220, 64),
			position: UDim2.fromOffset(145, 34),
			anchorPoint: new Vector2(0.5, 0.5),
			textSize: 24,
			icon: Assets.equipPets,
			iconSize: 25,
			cornerRadius: 12,
			gradient: () => {
				const allBestEquipped = bestAlreadyEquipped();
				return allBestEquipped ? Theme.gradients.red : Theme.gradients.green;
			},
			onClick: () => {
				const allBestEquipped = bestAlreadyEquipped();
				if (allBestEquipped) PetController.unequipAll();
				else PetController.equipBest();
			},
		}),
		1: makeIconButton("BulkDelete", () => actionMode() !== "Delete" ? "DEL" : checkedIds().size() === 0 ? "DONE" : confirmKey() === "MULTI_DEL" ? "SURE?" : "DEL " + checkedIds().size(), UDim2.fromOffset(58, 58), Theme.gradients.red, () => {
			if (actionMode() !== "Delete") { switchMode("Delete"); return; }
			const ids = checkedIds();
			if (ids.size() === 0) { switchMode("Equip"); return; }
			if (!askConfirm("MULTI_DEL")) return;
			PetController.deletePets(ids);
			switchMode("Equip");
		}, { position: UDim2.fromOffset(300, 34), anchorPoint: new Vector2(0.5, 0.5), cornerRadius: 10, textSize: 13 }),
		2: makeIconButton("SortPets", () => sortMode() === "Power" ? "POWER" : sortMode() === "Rarity" ? "RARITY" : "NEWEST", UDim2.fromOffset(76, 58), new ColorSequence(Color3.fromRGB(85, 190, 255), Color3.fromRGB(30, 115, 220)), () => sortMode(SORT_MODES[(SORT_MODES.indexOf(sortMode()) + 1) % SORT_MODES.size()]), { position: UDim2.fromOffset(370, 34), anchorPoint: new Vector2(0.5, 0.5), cornerRadius: 10, textSize: 12 }),
		3: makeIconButton("LockPets", "", UDim2.fromOffset(58, 58), () => actionMode() === "Lock" ? Theme.gradients.blue : new ColorSequence(Color3.fromRGB(255, 220, 95), Color3.fromRGB(215, 145, 20)), () => switchMode("Lock"), { icon: Assets.lock, position: UDim2.fromOffset(452, 34), anchorPoint: new Vector2(0.5, 0.5), cornerRadius: 10 }),
		4: create("Frame")({
			Name: "EquippedCounter",
			Size: UDim2.fromOffset(175, 52),
			Position: UDim2.fromOffset(620, 34),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(65, 185, 255),
			BorderSizePixel: 0,
			0: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
			1: create("UIStroke")({ Color: BLACK, Thickness: 3.5 }),
			2: create("ImageLabel")({ Name: "EquipIcon", Size: UDim2.fromOffset(27, 27), Position: UDim2.fromOffset(10, 12), BackgroundTransparency: 1, Image: Assets.equipPets, ScaleType: Enum.ScaleType.Fit }),
			3: create("TextLabel")({
				Size: new UDim2(1, -48, 1, 0),
				Position: UDim2.fromOffset(42, 0),
				BackgroundTransparency: 1,
				Text: () => equipped().size() + "/" + equippedLimit(),
				TextSize: 20,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				TextXAlignment: Enum.TextXAlignment.Center,
			}),
		}),
		5: create("Frame")({
			Name: "StorageCounter",
			Size: UDim2.fromOffset(175, 52),
			Position: UDim2.fromOffset(810, 34),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(65, 185, 255),
			BorderSizePixel: 0,
			0: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
			1: create("UIStroke")({ Color: BLACK, Thickness: 3.5 }),
			2: create("ImageLabel")({ Name: "StorageIcon", Size: UDim2.fromOffset(27, 27), Position: UDim2.fromOffset(10, 12), BackgroundTransparency: 1, Image: Assets.petStorage, ScaleType: Enum.ScaleType.Fit }),
			3: create("TextLabel")({
				Size: new UDim2(1, -48, 1, 0),
				Position: UDim2.fromOffset(42, 0),
				BackgroundTransparency: 1,
				Text: () => PetController.petIds().size() + "/" + storageLimit(),
				TextSize: 20,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				TextXAlignment: Enum.TextXAlignment.Center,
			}),
		}),
	});

	const leftPanel = create("Frame")({
		Name: "PetsInventoryWindow",
		Size: UDim2.fromOffset(920, 720),
		Position: UDim2.fromOffset(0, 0),
		BackgroundColor3: WHITE,
		BorderSizePixel: 0,
		ClipsDescendants: false,
		0: create("UICorner")({ CornerRadius: new UDim(0, 22) }),
		1: create("UIStroke")({ Color: OUTLINE, Thickness: 4, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
		3: searchBox,
		4: searchButton,
		5: filterButtons,
		6: equippedTitle,
		7: teamPower,
		8: equippedHolder,
		9: otherDivider,
		10: inventory,
		11: bottomActions,
	});

	const previewPanel = create("Frame")({
		Name: "PetPreviewPanel",
		Size: UDim2.fromOffset(340, 650),
		Position: UDim2.fromOffset(940, 40),
		BackgroundColor3: Color3.fromRGB(45, 105, 175),
		BorderSizePixel: 0,
		0: create("UICorner")({ CornerRadius: new UDim(0, 22) }),
		1: create("UIGradient")({ Color: selectedBackground, Rotation: 90 }),
		2: create("UIStroke")({ Color: OUTLINE, Thickness: 4, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
		3: create("UIStroke")({ Color: WHITE, Thickness: 1, Transparency: 0.72, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
		4: emptyPreview,
		5: previewContent,
	});

	const panels = create("Frame")({
		Name: "Panels",
		Size: UDim2.fromOffset(1280, 720),
		Position: UDim2.fromOffset(0, 0),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		0: leftPanel,
		1: previewPanel,
	});

	return Window({
		name: "PetsPanel",
		size: UDim2.fromOffset(1280, 720),
		visible: open,
		onClose: () => UiStore.close("pets"),
		instantClose: UiStore.isInstantClosing("pets"),
		isFully: true,
		background: false,
		title: false,
		close: false,
		content: panels,
	});
}
