import { TweenService } from "@rbxts/services";
import { cleanup, create, derive, effect, source, values } from "@rbxts/vide";
import { PetController } from "client/controllers/PetController";
import { Network } from "shared/network/Network";
import { OverlayController } from "client/controllers/OverlayController";
import { fillViewport, PetViewport } from "client/controllers/pets/PetVisuals";
import { ShineEffect } from "client/ui/utils/ShineEffect";
import { Rainbow } from "client/ui/utils/Rainbow";
import { tween } from "client/ui/utils/tween";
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
	strokeSelected: 4.5,
	selected: Color3.fromRGB(255, 255, 255),
	equipped: Color3.fromRGB(92, 222, 156),
	panel: Color3.fromRGB(34, 48, 76),
	panelDark: Color3.fromRGB(24, 35, 58),
	base: new ColorSequence(Color3.fromRGB(112, 145, 190), Color3.fromRGB(67, 94, 139)),
	gold: GOLD_GRADIENT,
};

const OUTLINE = Theme.colors.outline;
const CONFIRM_SECONDS = 3;
const INVENTORY_COLUMNS = 7;
const INVENTORY_ROW_HEIGHT = 124;
const INVENTORY_VISIBLE_ROWS = 4;
/** Cards pop in with a short stagger; the cap keeps big inventories from taking long to appear. */
const CARD_INTRO_STEP = 0.014;
const CARD_INTRO_CAP = 28;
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

const existCache = new Map<string, { count: number | undefined; at: number }>();
const existPending = new Set<string>();

function titleCase(text: string): string {
	return string.upper(string.sub(text, 1, 1)) + string.lower(string.sub(text, 2));
}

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

function makeIconButton(name: string, text: string | (() => string), size: UDim2, gradient: ColorSequence | (() => ColorSequence), onClick: () => void, options?: { icon?: string; position?: UDim2; anchorPoint?: Vector2; layoutOrder?: number; cornerRadius?: number; textSize?: number; visible?: () => boolean }) {
	return create("TextButton")({
		Name: name, Size: size, Position: options?.position, AnchorPoint: options?.anchorPoint, LayoutOrder: options?.layoutOrder, Visible: options?.visible,
		BackgroundColor3: WHITE, BorderSizePixel: 0, Text: "", AutoButtonColor: false, Activated: onClick,
		0: create("UICorner")({ CornerRadius: new UDim(0, options?.cornerRadius ?? 10) }),
		1: create("UIGradient")({ Color: gradient, Rotation: 90 }),
		2: create("UIStroke")({ Color: OUTLINE, Thickness: 2.5, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
		3: options?.icon ? create("ImageLabel")({ Name: "Icon", Size: UDim2.fromOffset(23, 23), Position: UDim2.fromScale(0.5, 0.5), AnchorPoint: new Vector2(0.5, 0.5), BackgroundTransparency: 1, Image: options.icon, ImageColor3: WHITE, ScaleType: Enum.ScaleType.Fit }) : create("TextLabel")({ Size: UDim2.fromScale(1, 1), BackgroundTransparency: 1, Text: text, TextSize: options?.textSize ?? 21, FontFace: Theme.fonts.display, TextColor3: WHITE, 0: create("UIStroke")({ Color: BLACK, Thickness: 2 }) }),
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
	const checkedIds = source<string[]>([]);
	const contextPetId = source<string | undefined>(undefined);
	const confirmKey = source("");
	let leftPanel: Frame | undefined;
	let contextMenu: Frame | undefined;
	let contextMenuScale: UIScale | undefined;
	let contextMenuStroke: UIStroke | undefined;
	let contextMenuTween: Tween | undefined;
	let contextMenuTransition = 0;
	/** First inventory row that is on screen; cards outside it keep their 3D model unloaded. */
	const firstVisibleRow = source(0);
	let confirmToken = 0;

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
	const teamFull = () => equipped().size() >= equippedLimit();
	const isChecked = (id: string) => checkedIds().includes(id);
	const deletableVisible = () => visibleOtherIds().filter((id) => {
		const record = PetController.getPet(id);
		return record !== undefined && !record.Locked && !record.Equipped;
	});

	effect(() => {
		if (!open()) {
			contextPetId(undefined);
			confirmKey("");
			actionMode("Equip");
			checkedIds([]);
			firstVisibleRow(0);
		}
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

	function closeContextMenu() {
		if (!contextMenu || !contextMenu.Visible) {
			contextPetId(undefined);
			confirmKey("");
			return;
		}
		contextPetId(undefined);
		confirmKey("");
		const transition = ++contextMenuTransition;
		contextMenuTween?.Cancel();
		contextMenuTween?.Destroy();
		contextMenuTween = TweenService.Create(contextMenu, new TweenInfo(0.11, Enum.EasingStyle.Quad, Enum.EasingDirection.In), {
			BackgroundTransparency: 1,
		});
		if (contextMenuScale) {
			const scaleTween = TweenService.Create(contextMenuScale, new TweenInfo(0.11, Enum.EasingStyle.Quad, Enum.EasingDirection.In), { Scale: 0.88 });
			scaleTween.Play();
		}
		if (contextMenuStroke) contextMenuStroke.Transparency = 1;
		contextMenuTween.Play();
		task.delay(0.12, () => {
			if (transition !== contextMenuTransition || !contextMenu || contextPetId() !== undefined) return;
			contextMenu.Visible = false;
		});
	}

	function switchMode(target: ActionMode) {
		checkedIds([]);
		confirmKey("");
		actionMode(actionMode() === target ? "Equip" : target);
	}

	function toggleSelectAll() {
		const eligible = deletableVisible();
		const current = checkedIds();
		const allChecked = eligible.size() > 0 && eligible.every((id) => current.includes(id));
		confirmKey("");
		checkedIds(allChecked ? [] : eligible);
	}

	/** Returns false when the click was rejected, so the card can shake. */
	function onCardClick(id: string): boolean {
		const record = PetController.getPet(id);
		if (!record) return true;
		const mode = actionMode();
		if (mode === "Lock") {
			PetController.setPetLocked(id, !record.Locked);
			selectedId(id);
			return true;
		}
		if (mode === "Delete") {
			if (record.Locked || record.Equipped) return false;
			const current = checkedIds();
			checkedIds(current.includes(id) ? current.filter((other) => other !== id) : [...current, id]);
			confirmKey("");
			selectedId(id);
			return true;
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
		return true;
	}
	function onCardClick(id: string): boolean {
		const record = PetController.getPet(id);
		if (!record) return true;
		const mode = actionMode();
		if (mode === "Lock") {
			PetController.setPetLocked(id, !record.Locked);
			return true;
		}
		if (mode === "Delete") {
			if (record.Locked || record.Equipped) return false;
			const current = checkedIds();
			checkedIds(current.includes(id) ? current.filter((other) => other !== id) : [...current, id]);
			confirmKey("");
			selectedId(id);
			return true;
		}

		PetController.setEquipped(id, !record.Equipped);
	}


	function openContextMenu(id: string, target: GuiObject, clickPosition: Vector3) {
		const parent = leftPanel;
		if (!parent || !contextMenu) return;
		if (contextPetId() === id && contextMenu.Visible) {
			closeContextMenu();
			return;
		}
		confirmKey("");
		contextPetId(id);
		const transition = ++contextMenuTransition;
		contextMenuTween?.Cancel();
		contextMenuTween?.Destroy();
		contextMenu.Visible = true;
		contextMenu.BackgroundTransparency = 1;
		if (contextMenuScale) contextMenuScale.Scale = 0.88;
		if (contextMenuStroke) contextMenuStroke.Transparency = 1;
		task.defer(() => {
			task.defer(() => {
				if (!contextMenu || contextPetId() !== id || !leftPanel || transition !== contextMenuTransition) return;
				const parentAbsolute = leftPanel.AbsolutePosition;
				const menuWidth = contextMenu.AbsoluteSize.X;
				const menuHeight = contextMenu.AbsoluteSize.Y;
				const clickX = clickPosition.X - parentAbsolute.X;
				const clickY = clickPosition.Y - parentAbsolute.Y;
				let x = clickX + 12;
				let y = clickY - 8;
				if (x + menuWidth > leftPanel.AbsoluteSize.X - 4) x = clickX - menuWidth - 12;
				x = math.clamp(x, 4, math.max(4, leftPanel.AbsoluteSize.X - menuWidth - 4));
				y = math.clamp(y, 4, math.max(4, leftPanel.AbsoluteSize.Y - menuHeight - 4));
				contextMenu.Position = UDim2.fromOffset(x, y);
			});
		});
		contextMenuTween = TweenService.Create(contextMenu, new TweenInfo(0.16, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
			BackgroundTransparency: 0.32,
		});
		contextMenuTween.Play();
		if (contextMenuScale) {
			const scaleTween = TweenService.Create(contextMenuScale, new TweenInfo(0.18, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Scale: 1 });
			scaleTween.Play();
		}
		if (contextMenuStroke) contextMenuStroke.Transparency = 0.15;
	}

	function deleteFromContext() {
		const id = contextPetId();
		const record = id ? PetController.getPet(id) : undefined;
		if (!id || !record || record.Locked || record.Equipped) return;
		const key = "CTX_DEL_" + id;
		if (!askConfirm(key)) return;
		PetController.deletePets([id]);
	}



	/** Small status badges use a short, restrained scale tween. */
	function usePop(active: () => boolean): UIScale {
		const ui = create("UIScale")({ Scale: active() ? 1 : 0 }) as UIScale;
		let currentTween: Tween | undefined;
		let previous = active();
		effect(() => {
			const now = active();
			if (now === previous) return;
			previous = now;
			currentTween?.Cancel();
			currentTween?.Destroy();
			if (now) ui.Scale = 0;
			currentTween = TweenService.Create(
				ui,
				new TweenInfo(0.14, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
				{ Scale: now ? 1 : 0 },
			);
			currentTween.Play();
		});
		cleanup(() => {
			currentTween?.Cancel();
			currentTween?.Destroy();
		});
		return ui;
	}

	/** Hover/pressed hint using the shared tooltip, so every control in the window explains itself. */
	function bindHint(target: GuiObject, title: string, body: () => string, accent = Color3.fromRGB(95, 165, 245)) {
		const hint = OverlayController.Bind(target, (tip) => {
			tip.AddBlock("Title", title, { textSize: 24, strokeThickness: 0, textColor: Color3.fromRGB(40, 40, 40) });
			tip.AddBlock("Div");
			tip.AddBlock("Body", "", { textSize: 17, strokeThickness: 0, textColor: Color3.fromRGB(70, 76, 96), maxWidth: 236 });
			tip.SetDynamicHolder("Body", body);
		});
		hint.SetBackgroundColor(WHITE);
		hint.SetBackgroundGradient(Color3.fromRGB(222, 228, 244));
		hint.SetShadowEnabled(false);
		hint.SetRarityColor(accent);
		cleanup(() => hint.Destroy());
	}

	function Card(id: string, index: () => number, equippedCard = false) {
		const record = () => PetController.getPet(id);
		const definition = () => {
			const current = record();
			return current ? getPet(current.PetId) : undefined;
		};
		const rarityColor = () => {
			const rarity = definition()?.Rarity;
			return rarity ? Theme.rarity[rarity] : Theme.rarity.Common;
		};
		const background = () => {
			const variant = record()?.Variant;
			if (variant === "Gold") return PET_CARD.gold;
			if (variant === "Rainbow") return Theme.gradients.rainbow;
			return PET_CARD.base;
		};
		const isSelected = () => isChecked(id);
		const deleteBlocked = () => actionMode() === "Delete" && (record()?.Locked === true || record()?.Equipped === true);
		const cardSize = equippedCard ? 112 : 116;
		const viewportSize = equippedCard ? 76 : 80;

		// Cards use short tweens rather than spring motion, keeping the grid calm.
		const cardScale = create("UIScale")({ Scale: 0.92 }) as UIScale;
		let card: Frame | undefined;
		let slot: Frame | undefined;
		let alive = true;
		let entered = false;
		let hovered = false;
		let pressed = false;
		let scaleTween: Tween | undefined;
		const animateCardScale = (target: number, duration = 0.13) => {
			scaleTween?.Cancel();
			scaleTween?.Destroy();
			scaleTween = TweenService.Create(
				cardScale,
				new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
				{ Scale: target },
			);
			scaleTween.Play();
		};
		const retarget = () => {
			if (slot) slot.ZIndex = pressed || hovered ? 3 : isSelected() ? 2 : 1;
			if (!entered) return;
			animateCardScale(pressed ? 0.97 : hovered ? 1.035 : isSelected() ? 1.015 : 1);
		};
		cleanup(() => {
			alive = false;
			scaleTween?.Cancel();
			scaleTween?.Destroy();
		});
		task.delay(math.min(math.max(index() - 1, 0), CARD_INTRO_CAP) * CARD_INTRO_STEP, () => {
			if (!alive) return;
			entered = true;
			animateCardScale(1, 0.18);
		});
		effect(() => {
			retarget();
		});

		const action = FeatureButton({
			name: "PetCard_" + id,
			size: UDim2.fromScale(1, 1),
			position: UDim2.fromScale(0.5, 0.5),
			anchorPoint: new Vector2(0.5, 0.5),
			faceTransparency: 1,
			lipHeight: 0,
			outlineThickness: 0,
			hoverScale: 1,
			pressScale: 1,
			content: create("Frame")({ Size: UDim2.fromScale(1, 1), BackgroundTransparency: 1 }),
			onHoverChange: (isHovered) => {
				hovered = isHovered;
				retarget();
			},
			onPressStart: () => { pressed = true; retarget(); },
			onPressEnd: () => { pressed = false; retarget(); },
			onClick: () => { onCardClick(id); },
		});
		action.ZIndex = 4;
		const faceButton = action.FindFirstChild("FaceButton", true) as TextButton | undefined;
		if (faceButton) {
			cleanup(faceButton.InputBegan.Connect((input) => {
				if (input.UserInputType === Enum.UserInputType.MouseButton2) openContextMenu(id, action, input.Position);
			}));
		}

		const viewport = PetViewport({
			name: "PetModel",
			size: UDim2.fromOffset(viewportSize, viewportSize),
			position: UDim2.fromScale(0.5, 0.36),
			anchorPoint: new Vector2(0.5, 0.5),
			backgroundColor: WHITE,
			backgroundTransparency: 1,
			cornerRadius: 12,
		}, undefined);
		// Inventory cards only build their 3D model while their row is on (or next to) the screen.
		const nearView = derive(() => {
			if (equippedCard) return true;
			const row = math.floor(math.max(index() - 1, 0) / INVENTORY_COLUMNS);
			const first = firstVisibleRow();
			return row >= first - 1 && row <= first + INVENTORY_VISIBLE_ROWS + 1;
		});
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
			if (!nearView()) {
				petIcon.Visible = definitionIcon !== undefined && definitionIcon !== "";
				petIcon.Image = definitionIcon ?? "";
				viewport.Visible = false;
				fillViewport(viewport, undefined);
				return;
			}
			petIcon.Visible = definitionIcon !== undefined && definitionIcon !== "";
			petIcon.Image = definitionIcon ?? "";
			viewport.Visible = definitionIcon === undefined || definitionIcon === "";
			fillViewport(viewport, definitionIcon ? undefined : visual?.PetId, visual?.Variant ?? "Normal", visual?.Shiny === true);

		});

		const shiny = record()?.Shiny === true;
		const shine = ShineEffect({ visible: shiny, duration: 1.65, delay: 0.15 });
		const cardOutline = create("UIStroke")({
			Color: () => isChecked(id) ? Color3.fromRGB(235, 70, 85) : equippedCard ? PET_CARD.equipped : OUTLINE,
			Thickness: () => isChecked(id) ? PET_CARD.strokeSelected : PET_CARD.stroke,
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
			TextSize: equippedCard ? 13 : 14,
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

		card = create("Frame")({
			Name: "PetCard",
			AnchorPoint: new Vector2(0.5, 0.5),
			Position: UDim2.fromScale(0.5, 0.5),
			Size: UDim2.fromScale(1, 1),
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
				TextSize: equippedCard ? 16 : 19,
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
				0: usePop(() => record()?.Locked === true),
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
				2: usePop(() => record()?.Equipped === true),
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
			12: create("TextLabel")({
				Name: "ShinyBadge", Size: UDim2.fromOffset(38, 16),
				Position: new UDim2(1, -4, 0, 22), AnchorPoint: new Vector2(1, 0),
				BackgroundTransparency: 1, Text: "SHINY", TextSize: 9,
				FontFace: Theme.fonts.display, TextColor3: WHITE,
				TextStrokeColor3: BLACK, TextStrokeTransparency: 0.25,
				0: create("UIGradient")({ Color: SHINY_GRADIENT, Rotation: 90 }),
				Visible: () => record()?.Shiny === true, ZIndex: 3,
			}),
			14: create("Frame")({
				Name: "ProtectedVeil",
				Size: UDim2.fromScale(1, 1),
				BackgroundColor3: Color3.fromRGB(22, 26, 52),
				BackgroundTransparency: 0.45,
				BorderSizePixel: 0,
				Visible: deleteBlocked,
				ZIndex: 3,
				0: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
			}),
			10: action,
			15: cardScale,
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

		// The slot keeps the grid cell fixed while the card inside scales and tilts freely.
		slot = create("Frame")({
			Name: "PetSlot",
			Size: UDim2.fromOffset(cardSize, cardSize),
			LayoutOrder: index,
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			0: card,
		});
		return slot;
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
			Size: UDim2.fromOffset(112, 112),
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

	// ---- search ----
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
		1: create("UIPadding")({ PaddingLeft: new UDim(0, 10), PaddingRight: new UDim(0, 30) }),
		2: create("UIStroke")({ Color: OUTLINE, Thickness: 2 }),
		3: create("TextButton")({
			Name: "ClearSearch",
			Size: UDim2.fromOffset(24, 24),
			Position: new UDim2(1, 26, 0.5, 0),
			AnchorPoint: new Vector2(1, 0.5),
			BackgroundTransparency: 1,
			Text: "✕",
			TextSize: 15,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(125, 135, 155),
			Visible: () => query() !== "",
			Activated: () => query(""),
		}),
	}) as TextBox;
	cleanup(searchBox.GetPropertyChangedSignal("Text").Connect(() => query(searchBox.Text)));
	effect(() => {
		if (query() === "" && searchBox.Text !== "") searchBox.Text = "";
	});

	const searchButton = makeIconButton("SearchToggle", "⌕", UDim2.fromOffset(42, 42), Theme.gradients.blue, () => {
		const shouldShowSearch = !searchVisible();
		searchVisible(shouldShowSearch);
		if (shouldShowSearch) task.defer(() => searchBox.CaptureFocus());
		else { searchBox.ReleaseFocus(); searchBox.Text = ""; query(""); }
	}, { position: new UDim2(1, -222, 0, 10), anchorPoint: new Vector2(1, 0), cornerRadius: 11, textSize: 29 });
	bindHint(searchButton, "Search", () => "Find pets by name, rarity or variant.");

	const FILTER_OFF = new ColorSequence(Color3.fromRGB(160, 170, 190), Color3.fromRGB(105, 115, 140));
	const filterAll = makeIconButton("FilterAll", "ALL", UDim2.fromOffset(38, 38), () => quickFilter() === "All" ? Theme.gradients.blue : FILTER_OFF, () => quickFilter("All"), { layoutOrder: 1, cornerRadius: 9, textSize: 12 });
	const filterLocked = makeIconButton("FilterLocked", "", UDim2.fromOffset(38, 38), () => quickFilter() === "Locked" ? Theme.gradients.blue : FILTER_OFF, () => quickFilter(quickFilter() === "Locked" ? "All" : "Locked"), { icon: Assets.lock, layoutOrder: 2, cornerRadius: 9 });
	const filterShiny = makeIconButton("FilterShiny", "✦", UDim2.fromOffset(38, 38), () => quickFilter() === "Shiny" ? Theme.gradients.blue : FILTER_OFF, () => quickFilter(quickFilter() === "Shiny" ? "All" : "Shiny"), { layoutOrder: 3, cornerRadius: 9, textSize: 22 });
	bindHint(filterAll, "All Pets", () => "Show every pet in your inventory.");
	bindHint(filterLocked, "Locked Pets", () => "Only show pets you have locked.");
	bindHint(filterShiny, "Shiny Pets", () => "Only show shiny pets.");
	const filterButtons = create("Frame")({
		Name: "QuickFilters", Size: UDim2.fromOffset(126, 42), Position: new UDim2(1, -90, 0, 10),
		AnchorPoint: new Vector2(1, 0), BackgroundTransparency: 1,
		0: create("UIListLayout")({ FillDirection: Enum.FillDirection.Horizontal, HorizontalAlignment: Enum.HorizontalAlignment.Right, VerticalAlignment: Enum.VerticalAlignment.Center, Padding: new UDim(0, 3) }),
		1: filterAll,
		2: filterLocked,
		3: filterShiny,
	});

	// ---- team header ----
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
	// Team power counts up smoothly and gets one subtle emphasis tween on change.
	const [shownPower] = tween(equippedPower, 0.45);
	const powerScale = create("UIScale")({ Scale: 1 }) as UIScale;
	let powerTween: Tween | undefined;
	let lastPower = equippedPower();
	effect(() => {
		const power = equippedPower();
		if (power !== lastPower) {
			powerTween?.Cancel();
			powerTween?.Destroy();
			powerScale.Scale = 1;
			powerTween = TweenService.Create(powerScale, new TweenInfo(0.12, Enum.EasingStyle.Quad, Enum.EasingDirection.Out, 0, true), { Scale: 1.045 });
			powerTween.Play();
		}
		lastPower = power;
	});
	cleanup(() => { powerTween?.Cancel(); powerTween?.Destroy(); });
	const teamPower = create("TextLabel")({
		Name: "TeamPower",
		Size: UDim2.fromOffset(330, 30),
		Position: new UDim2(1, -22, 0, 48),
		AnchorPoint: new Vector2(1, 0),
		BackgroundTransparency: 1,
		Text: () => "TEAM POWER  x" + formatCompact(shownPower()),
		TextSize: 19,
		FontFace: Theme.fonts.display,
		TextColor3: Color3.fromRGB(55, 135, 225),
		TextXAlignment: Enum.TextXAlignment.Right,
		0: powerScale,
	});
	const equippedHolder = create("Frame")({
		Name: "EquippedPets",
		Size: new UDim2(1, -40, 0, 124),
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

	// ---- inventory banner ----
	// ---- inventory banner: doubles as the mode indicator ----
	const bannerText = () => {
		const mode = actionMode();
		if (mode === "Lock") return "CLICK PETS TO LOCK / UNLOCK";
		if (mode === "Delete") return checkedIds().size() > 0 ? "DELETE " + checkedIds().size() + " SELECTED" : "SELECT PETS TO DELETE";
		return "INVENTORY  •  " + visibleOtherIds().size();
	};
	const bannerColor = () => actionMode() === "Lock" ? Color3.fromRGB(240, 170, 40) : actionMode() === "Delete" ? Color3.fromRGB(232, 55, 72) : WHITE;
	const bannerScale = create("UIScale")({ Scale: 1 }) as UIScale;
	let bannerTween: Tween | undefined;
	let bannerReady = false;
	effect(() => {
		actionMode();
		if (bannerReady) {
			bannerTween?.Cancel();
			bannerTween?.Destroy();
			bannerScale.Scale = 1;
			bannerTween = TweenService.Create(bannerScale, new TweenInfo(0.12, Enum.EasingStyle.Quad, Enum.EasingDirection.Out, 0, true), { Scale: 1.035 });
			bannerTween.Play();
		}
		bannerReady = true;
	});
	cleanup(() => { bannerTween?.Cancel(); bannerTween?.Destroy(); });
	const selectAllButton = makeIconButton("SelectAll", () => deletableVisible().size() > 0 && deletableVisible().every((id) => isChecked(id)) ? "NONE" : "ALL", UDim2.fromOffset(62, 28), Theme.gradients.red, () => toggleSelectAll(), {
		position: new UDim2(1, 0, 0.5, 0), anchorPoint: new Vector2(1, 0.5), cornerRadius: 9, textSize: 14,
		visible: () => actionMode() === "Delete",
	});
	bindHint(selectAllButton, "Select All", () => "Select every pet shown below that is not locked, or clear the selection.", Color3.fromRGB(232, 55, 72));
	const otherDivider = create("Frame")({
		Name: "OtherPetsDivider",
		Size: new UDim2(1, -48, 0, 28),
		Position: UDim2.fromOffset(24, 202),
		BackgroundTransparency: 1,
		0: create("Frame")({
			Size: new UDim2(1, 0, 0, 2),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(205, 215, 232),
			BorderSizePixel: 0,
		}),
		1: create("TextLabel")({
			Name: "Banner",
			Size: UDim2.fromOffset(0, 28),
			AutomaticSize: Enum.AutomaticSize.X,
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: bannerColor,
			BorderSizePixel: 0,
			Text: bannerText,
			TextSize: 21,
			FontFace: Theme.fonts.display,
			TextColor3: () => actionMode() === "Equip" ? Color3.fromRGB(95, 165, 245) : WHITE,
			0: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			1: create("UIPadding")({ PaddingLeft: new UDim(0, 20), PaddingRight: new UDim(0, 20) }),
			2: create("UIStroke")({ Color: BLACK, Thickness: 2, Transparency: () => actionMode() === "Equip" ? 1 : 0 }),
			3: bannerScale,
		}),
		2: selectAllButton,
	});

		Size: new UDim2(1, -48, 0, 28),
		Position: UDim2.fromOffset(24, 202),
		BackgroundTransparency: 1,
		0: create("Frame")({
			Size: new UDim2(1, 0, 0, 2),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(205, 215, 232),
			BorderSizePixel: 0,
		}),
		1: create("TextLabel")({
			Name: "Banner",
			Size: UDim2.fromOffset(0, 28),
			AutomaticSize: Enum.AutomaticSize.X,
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: WHITE,
			BorderSizePixel: 0,
			Text: () => "INVENTORY  •  " + visibleOtherIds().size(),
			TextSize: 21,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(95, 165, 245),
			0: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			1: create("UIPadding")({ PaddingLeft: new UDim(0, 20), PaddingRight: new UDim(0, 20) }),
		}),
	});
		const inventory = create("ScrollingFrame")({
		Name: "OtherPetsGrid",
		Size: new UDim2(1, -36, 0, 330),
		Position: UDim2.fromOffset(18, 236),
		BackgroundColor3: Color3.fromRGB(205, 220, 245),
		BackgroundTransparency: 0.55,
		BorderSizePixel: 0,
		ScrollBarThickness: 8,
		ScrollBarImageColor3: Color3.fromRGB(135, 150, 180),
		CanvasSize: UDim2.fromOffset(0, 0),
		AutomaticCanvasSize: Enum.AutomaticSize.Y,
		ScrollingDirection: Enum.ScrollingDirection.Y,
		ClipsDescendants: true,
		0: create("UIPadding")({
			PaddingTop: new UDim(0, 5), PaddingBottom: new UDim(0, 8),
			PaddingLeft: new UDim(0, 6), PaddingRight: new UDim(0, 6),
		}),
		1: create("UIGridLayout")({
			CellSize: UDim2.fromOffset(116, 116),
			CellPadding: UDim2.fromOffset(8, 8),
			FillDirection: Enum.FillDirection.Horizontal,
			FillDirectionMaxCells: INVENTORY_COLUMNS,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		2: otherCards,
		3: create("TextLabel")({
			Name: "EmptyPets",
			Size: UDim2.fromScale(1, 0.4),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Visible: () => visibleOtherIds().size() === 0,
			Text: () => otherPets().size() === 0 ? "No other pets yet\nHatch eggs to collect more!" : "No pets match this filter\nTry another search or filter",
			TextSize: 21,
			LineHeight: 1.15,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(125, 138, 160),
		}),
		4: create("UICorner")({ CornerRadius: new UDim(0, 14) }),
	}) as ScrollingFrame;
	cleanup(inventory.GetPropertyChangedSignal("CanvasPosition").Connect(() => {
		firstVisibleRow(math.max(0, math.floor((inventory.CanvasPosition.Y - 5) / INVENTORY_ROW_HEIGHT)));
	}));

	// ---- bottom bar ----
	const equipBestButton = FeatureButton({
		name: "EquipBestToggle",
		text: () => bestAlreadyEquipped() ? "UNEQUIP ALL" : "EQUIP BEST",
		size: UDim2.fromOffset(220, 64),
		position: UDim2.fromOffset(145, 34),
		anchorPoint: new Vector2(0.5, 0.5),
		textSize: 24,
		icon: Assets.equipPets,
		iconSize: 25,
		cornerRadius: 12,
		gradient: () => bestAlreadyEquipped() ? Theme.gradients.red : Theme.gradients.green,
		onClick: () => {
			if (bestAlreadyEquipped()) PetController.unequipAll();
			else PetController.equipBest();
		},
	});
	bindHint(equipBestButton, "Equip Best", () => bestAlreadyEquipped() ? "Send your whole team back to the inventory." : "Equip your strongest pets. Locked pets are included, so lock the ones you love.");
	const bulkDeleteButton = makeIconButton("BulkDelete", () => actionMode() !== "Delete" ? "DEL" : checkedIds().size() === 0 ? "DONE" : confirmKey() === "MULTI_DEL" ? "SURE?" : "DEL " + checkedIds().size(), UDim2.fromOffset(58, 58), Theme.gradients.red, () => {
		if (actionMode() !== "Delete") { switchMode("Delete"); return; }
		const ids = checkedIds();
		if (ids.size() === 0) { switchMode("Equip"); return; }
		if (!askConfirm("MULTI_DEL")) return;
		PetController.deletePets(ids);
		switchMode("Equip");
	}, { position: UDim2.fromOffset(300, 34), anchorPoint: new Vector2(0.5, 0.5), cornerRadius: 10, textSize: 13 });
	bindHint(bulkDeleteButton, "Delete Mode", () => "Select several pets, then press again to delete them. Locked and equipped pets are protected.", Color3.fromRGB(232, 55, 72));
	const sortButton = makeIconButton("SortPets", () => sortMode() === "Power" ? "POWER" : sortMode() === "Rarity" ? "RARITY" : "NEWEST", UDim2.fromOffset(76, 58), new ColorSequence(Color3.fromRGB(85, 190, 255), Color3.fromRGB(30, 115, 220)), () => sortMode(SORT_MODES[(SORT_MODES.indexOf(sortMode()) + 1) % SORT_MODES.size()]), { position: UDim2.fromOffset(370, 34), anchorPoint: new Vector2(0.5, 0.5), cornerRadius: 10, textSize: 12 });
	bindHint(sortButton, "Sort Pets", () => "Sorted by " + string.lower(sortMode()) + ". Click to change the order.");
	const lockModeButton = makeIconButton("LockPets", "", UDim2.fromOffset(58, 58), () => actionMode() === "Lock" ? Theme.gradients.blue : new ColorSequence(Color3.fromRGB(255, 220, 95), Color3.fromRGB(215, 145, 20)), () => switchMode("Lock"), { icon: Assets.lock, position: UDim2.fromOffset(452, 34), anchorPoint: new Vector2(0.5, 0.5), cornerRadius: 10 });
	bindHint(lockModeButton, "Lock Mode", () => "Click pets to lock them so they can't be deleted. Click again to unlock.", Color3.fromRGB(240, 170, 40));

	const equippedCounter = create("Frame")({
		Name: "EquippedCounter",
		Size: UDim2.fromOffset(175, 52),
		Position: UDim2.fromOffset(620, 34),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: () => teamFull() ? Color3.fromRGB(70, 200, 95) : Color3.fromRGB(65, 185, 255),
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
	});
	bindHint(equippedCounter, "Team Slots", () => equipped().size() + " of " + equippedLimit() + " team slots used. Upgrades unlock more slots.", Color3.fromRGB(70, 200, 95));
	const storageRatio = () => PetController.petIds().size() / math.max(1, storageLimit());
	const storageCounter = create("Frame")({
		Name: "StorageCounter",
		Size: UDim2.fromOffset(175, 52),
		Position: UDim2.fromOffset(810, 34),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: () => storageRatio() >= 1 ? Color3.fromRGB(238, 80, 90) : storageRatio() >= 0.9 ? Color3.fromRGB(255, 170, 60) : Color3.fromRGB(65, 185, 255),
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
	});
	bindHint(storageCounter, "Pet Storage", () => storageRatio() >= 1 ? "Storage is full! Delete pets or upgrade to hatch more." : PetController.petIds().size() + " of " + storageLimit() + " pets stored.", Color3.fromRGB(255, 170, 60));
	const makeContextMenuButton = (name: string, text: () => string, onClick: () => void, disabled: () => boolean = () => false) => {
		const scale = create("UIScale")({ Scale: 1 }) as UIScale;
		const button = create("TextButton")({
			Name: name,
			Size: UDim2.fromOffset(0, 30),
			AutomaticSize: Enum.AutomaticSize.X,
			BackgroundColor3: BLACK,
			BackgroundTransparency: 0.34,
			BorderSizePixel: 0,
			Text: text,
			TextSize: 15,
			FontFace: Theme.fonts.bold,
			TextColor3: () => disabled() ? Color3.fromRGB(125, 125, 125) : WHITE,
			TextXAlignment: Enum.TextXAlignment.Left,
			AutoButtonColor: false,
			Active: () => !disabled(),
			Selectable: true,
			ZIndex: 101,
			Activated: () => { if (!disabled()) onClick(); },
			0: create("UICorner")({ CornerRadius: new UDim(0, 4) }),
			1: create("UIPadding")({ PaddingLeft: new UDim(0, 12), PaddingRight: new UDim(0, 12) }),
			2: scale,
		}) as TextButton;
		let hover = false;
		let pressed = false;
		let buttonTween: Tween | undefined;
		let scaleTween: Tween | undefined;
		const animate = () => {
			buttonTween?.Cancel();
			buttonTween?.Destroy();
			scaleTween?.Cancel();
			scaleTween?.Destroy();
			buttonTween = TweenService.Create(button, new TweenInfo(0.1, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
				BackgroundTransparency: pressed ? 0.12 : hover ? 0.22 : 0.34,
			});
			scaleTween = TweenService.Create(scale, new TweenInfo(0.1, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
				Scale: pressed ? 0.96 : hover ? 1.035 : 1,
			});
			buttonTween.Play();
			scaleTween.Play();
		};
		cleanup(button.MouseEnter.Connect(() => { hover = true; animate(); }));
		cleanup(button.MouseLeave.Connect(() => { hover = false; pressed = false; animate(); }));
		cleanup(button.InputBegan.Connect((input) => {
			if (input.UserInputType === Enum.UserInputType.MouseButton1 || input.UserInputType === Enum.UserInputType.Touch) {
				pressed = true;
				animate();
			}
		}));
		cleanup(button.InputEnded.Connect((input) => {
			if (input.UserInputType === Enum.UserInputType.MouseButton1 || input.UserInputType === Enum.UserInputType.Touch) {
				pressed = false;
				animate();
			}
		}));
		cleanup(() => {
			buttonTween?.Cancel();
			buttonTween?.Destroy();
			scaleTween?.Cancel();
			scaleTween?.Destroy();
		});
		return button;
	};

	contextMenuScale = create("UIScale")({ Scale: 0.88 }) as UIScale;
	contextMenuStroke = create("UIStroke")({ Color: BLACK, Thickness: 1.5, Transparency: 1 });
	contextMenu = create("Frame")({
		Name: "PetContextMenu",
		Size: UDim2.fromOffset(0, 0),
		AutomaticSize: Enum.AutomaticSize.XY,
		Visible: false,
		BackgroundColor3: BLACK,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ZIndex: 100,
		0: create("UICorner")({ CornerRadius: new UDim(0, 6) }),
		1: contextMenuStroke,
		2: contextMenuScale,
		3: create("UIPadding")({ PaddingTop: new UDim(0, 6), PaddingBottom: new UDim(0, 6), PaddingLeft: new UDim(0, 6), PaddingRight: new UDim(0, 6) }),
		4: create("UIListLayout")({ FillDirection: Enum.FillDirection.Vertical, HorizontalAlignment: Enum.HorizontalAlignment.Left, VerticalAlignment: Enum.VerticalAlignment.Center, Padding: new UDim(0, 3), SortOrder: Enum.SortOrder.LayoutOrder }),
		5: makeContextMenuButton("Lock", () => {
			const record = contextPetId() ? PetController.getPet(contextPetId()!) : undefined;
			return record?.Locked ? "Unlock" : "Lock";
		}, () => {
			const id = contextPetId();
			const record = id ? PetController.getPet(id) : undefined;
			if (id && record) PetController.setPetLocked(id, !record.Locked);
		}),
		6: makeContextMenuButton("Delete", () => {
			const id = contextPetId();
			return id && confirmKey() === "CTX_DEL_" + id ? "Confirm Delete" : "Delete";
		}, deleteFromContext, () => {
			const id = contextPetId();
			const record = id ? PetController.getPet(id) : undefined;
			return !record || record.Locked || record.Equipped;
		}),
		7: makeContextMenuButton("Equip", () => {
			const id = contextPetId();
			return id && PetController.getPet(id)?.Equipped ? "Unequip" : "Equip";
		}, () => {
			const id = contextPetId();
			const record = id ? PetController.getPet(id) : undefined;
			if (id && record) PetController.setEquipped(id, !record.Equipped);
		}, () => {
			const id = contextPetId();
			const record = id ? PetController.getPet(id) : undefined;
			return !record || (!record.Equipped && teamFull());
		}),
	});

	const bottomActions = create("Frame")({
		Name: "BottomActions",
		Size: UDim2.fromOffset(900, 68),
		Position: new UDim2(0.5, 0, 1, -34),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		0: equipBestButton,
		1: bulkDeleteButton,
		2: sortButton,
		3: lockModeButton,
		4: equippedCounter,
		5: storageCounter,
	});

	leftPanel = create("Frame")({
		Name: "PetsInventoryWindow",
		Size: UDim2.fromOffset(920, 640),
		Position: UDim2.fromOffset(0, 80),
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
		12: contextMenu,
	});

	const panels = create("Frame")({
		Name: "Panels",
		Size: UDim2.fromOffset(920, 720),
		Position: UDim2.fromOffset(0, 0),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		0: leftPanel,
	});

	return Window({
		name: "PetsPanel",
		size: UDim2.fromOffset(920, 720),
		visible: open,
		onClose: () => UiStore.close("pets"),
		instantClose: UiStore.isInstantClosing("pets"),
		isFully: true,
		background: false,
		shadow: false,
		title: "PETS",
		content: panels,
	});
}