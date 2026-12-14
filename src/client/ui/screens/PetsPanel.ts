import { GuiService, RunService, TweenService } from "@rbxts/services";
import { cleanup, create, derive, effect, source, values } from "@rbxts/vide";
import { PetController } from "client/controllers/PetController";
import { Network } from "shared/network/Network";
import { OverlayController } from "client/controllers/OverlayController";
import { fillViewport, PetViewport } from "client/controllers/pets/PetVisuals";
import { ShineEffect } from "client/ui/utils/ShineEffect";
import { Rainbow } from "client/ui/utils/Rainbow";
import { tween } from "client/ui/utils/tween";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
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
const INVENTORY_COLUMNS = 5;
const INVENTORY_ROW_HEIGHT = 124;
const INVENTORY_VISIBLE_ROWS = 4;
/** Pet cards use the same staggered spring reveal as rebirth and upgrade cards. */
const CARD_REVEAL_DURATION = 0.28;
const CARD_REVEAL_STAGGER = 0.035;
const CARD_REVEAL_STAGGER_CAP = 8;
const EXIST_TTL = 30;
const EXIST_RETRY = 0.75;
const EXIST_RETRY_DELAY = 1;

function backOut(value: number): number {
	const c1 = 1.70158;
	const c3 = c1 + 1;
	const shifted = value - 1;
	return 1 + c3 * shifted * shifted * shifted + c1 * shifted * shifted;
}

function quintOut(value: number): number {
	const inverse = 1 - value;
	return 1 - inverse * inverse * inverse * inverse * inverse;
}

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
const existPending = new Map<string, Set<() => void>>();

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

	// Several cards can request the same pet variant at once. Join the existing
	// request instead of dropping the second card's refresh callback.
	const pending = existPending.get(key);
	if (pending) {
		pending.add(onUpdate);
		return;
	}

	const subscribers = new Set<() => void>();
	subscribers.add(onUpdate);
	existPending.set(key, subscribers);
	task.spawn(() => {
		const [ok, count] = pcall(() =>
			Network.invokeServer("GetPetExist", record.PetId, record.Variant ?? "Normal", record.Shiny === true),
		);
		const resolvedCount = ok && typeIs(count, "number") && count >= 0 ? count as number : undefined;
		existPending.delete(key);
		existCache.set(key, { count: resolvedCount, at: os.clock() });
		for (const subscriber of subscribers) subscriber();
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

function makeIconButton(name: string, text: string | (() => string), size: UDim2, gradient: ColorSequence | (() => ColorSequence), onClick: () => void, options?: { icon?: string; iconSize?: number; position?: UDim2; anchorPoint?: Vector2; layoutOrder?: number; cornerRadius?: number; textSize?: number; visible?: () => boolean }) {
	const content = create("Frame")({
		Name: "ButtonContent",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		ZIndex: 2,
		0: options?.icon
			? create("ImageLabel")({
				Name: "Icon",
				Size: UDim2.fromOffset(options.iconSize ?? 23, options.iconSize ?? 23),
				Position: UDim2.fromScale(0.5, 0.5),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Image: options.icon,
				ImageColor3: WHITE,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 2,
			})
			: create("TextLabel")({
				Name: "Label",
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: text,
				TextSize: options?.textSize ?? 21,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				ZIndex: 2,
				[0]: create("UIStroke")({ Color: BLACK, Thickness: 2 }),
			}),
	});
	return FeatureButton({
		name,
		size,
		position: options?.position,
		anchorPoint: options?.anchorPoint,
		layoutOrder: options?.layoutOrder,
		visible: options?.visible,
		gradient,
		outlineColor: OUTLINE,
		outlineThickness: 2.5,
		cornerRadius: options?.cornerRadius ?? 10,
		lipHeight: 4,
		hoverScale: 1.07,
		pressScale: 0.93,
		content,
		onClick,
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
	let contextMenuContent: Frame | undefined;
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

	function getContextMenuScale() {
		if (!leftPanel) return 1;
		return leftPanel.AbsoluteSize.X / math.max(leftPanel.Size.X.Offset, 1);
	}

	function positionContextMenu(clickPosition: Vector3, id: string, transition: number) {
		if (!contextMenu || !leftPanel || !contextMenuContent) return false;
		const parentScale = getContextMenuScale();
		const contentSize = contextMenuContent.AbsoluteSize;
		if (contentSize.X <= 1 || contentSize.Y <= 1 || parentScale <= 0) return false;
		const menuScale = contextMenuScale?.Scale ?? 1;
		const measuredSize = contentSize.div(parentScale * math.max(menuScale, 0.01));
		contextMenu.Size = UDim2.fromOffset(math.ceil(measuredSize.X), math.ceil(measuredSize.Y));
		const pointer = new Vector2(clickPosition.X, clickPosition.Y).sub(GuiService.GetGuiInset()[0]);
		const pointerLocal = pointer.sub(leftPanel.AbsolutePosition).div(parentScale);
		const panelSize = leftPanel.AbsoluteSize.div(parentScale);
		const gap = 14;
		let x = pointerLocal.X + gap;
		let y = pointerLocal.Y;
		if (x + measuredSize.X > panelSize.X - 10) x = pointerLocal.X - measuredSize.X - gap;
		x = math.clamp(x, 10, math.max(10, panelSize.X - measuredSize.X - 10));
		y = math.clamp(y, 10, math.max(10, panelSize.Y - measuredSize.Y - 10));
		contextMenu.Position = UDim2.fromOffset(x, y);
		if (transition === contextMenuTransition && contextPetId() === id) {
			contextMenu.Visible = true;
			if (contextMenuScale) {
				contextMenuTween?.Cancel();
				contextMenuTween?.Destroy();
				contextMenuTween = TweenService.Create(contextMenuScale, new TweenInfo(0.09, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Scale: 1 });
				contextMenuTween.Play();
			}
		}
		return true;
	}

	function closeContextMenu() {
		contextPetId(undefined);
		confirmKey("");
		contextMenuTransition++;
		contextMenuTween?.Cancel();
		contextMenuTween?.Destroy();
		contextMenuTween = undefined;
		if (contextMenu) contextMenu.Visible = false;
	}

	function openContextMenu(id: string, clickPosition: Vector3) {
		if (!contextMenu || !leftPanel || !contextMenuContent) return;
		if (contextPetId() === id && contextMenu.Visible) {
			closeContextMenu();
			return;
		}
		contextPetId(id);
		confirmKey("");
		const transition = ++contextMenuTransition;
		contextMenuTween?.Cancel();
		contextMenuTween?.Destroy();
		contextMenu.Visible = false;
		if (contextMenuScale) contextMenuScale.Scale = 0.9;
		task.spawn(() => {
			for (let frame = 0; frame < 4; frame++) {
				RunService.RenderStepped.Wait();
				if (transition !== contextMenuTransition || contextPetId() !== id || !contextMenu) return;
				if (positionContextMenu(clickPosition, id, transition)) return;
			}
			if (transition === contextMenuTransition && contextPetId() === id) positionContextMenu(clickPosition, id, transition);
		});
	}

	function deleteFromContext() {
		const id = contextPetId();
		const record = id ? PetController.getPet(id) : undefined;
		if (!id || !record || record.Locked || record.Equipped) return;
		if (!askConfirm("CTX_DEL_" + id)) return;
		PetController.deletePets([id]);
		confirmKey("");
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

	function onCardClick(id: string) {
		const record = PetController.getPet(id);
		if (!record) return;
		closeContextMenu();
		const mode = actionMode();
		if (mode === "Lock") {
			PetController.setPetLocked(id, !record.Locked);
			return;
		}
		if (mode === "Delete") {
			if (record.Locked || record.Equipped) return;
			const current = checkedIds();
			checkedIds(current.includes(id) ? current.filter((other) => other !== id) : [...current, id]);
			confirmKey("");
			return;
		}
		PetController.setEquipped(id, !record.Equipped);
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
		const cardSize = equippedCard ? 124 : 140;
		const viewportSize = equippedCard ? 76 : 80;

		// Reveal motion is separate from hover/press scaling so both animations remain independent.
		const revealProgress = source(0);
		const revealScale = create("UIScale")({ Scale: () => backOut(revealProgress()) });
		let card: Frame | undefined;
		let slot: Frame | undefined;
		let alive = true;
		let entered = false;
		let hovered = false;
		let pressed = false;
		const cardScale = create("UIScale")({ Scale: 1 }) as UIScale;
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
		const revealDelay = math.min(math.max(index() - 1, 0), CARD_REVEAL_STAGGER_CAP) * CARD_REVEAL_STAGGER;
		task.delay(revealDelay, () => {
			if (!alive) return;
			entered = true;
			const startedAt = os.clock();
			task.spawn(() => {
				while (alive) {
					const alpha = math.clamp((os.clock() - startedAt) / CARD_REVEAL_DURATION, 0, 1);
					revealProgress(1 - math.pow(1 - alpha, 2));
					if (alpha >= 1) break;
					RunService.RenderStepped.Wait();
				}
				if (alive) revealProgress(1);
				retarget();
			});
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
			content: false,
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
				if (input.UserInputType === Enum.UserInputType.MouseButton2) openContextMenu(id, input.Position);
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
			Size: UDim2.fromScale(viewportSize / cardSize, viewportSize / cardSize),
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
			Size: UDim2.fromScale(0.92, 0.14),
			Position: UDim2.fromScale(0.5, 0.79),
			AnchorPoint: new Vector2(0.5, 0.5),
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
			Position: () => new UDim2(0.5, 0, 0.5, 8 * (1 - quintOut(math.clamp(revealProgress(), 0, 1)))),
			Rotation: () => (index() % 2 === 0 ? -4 : 4) * (1 - backOut(revealProgress())),
			Size: UDim2.fromScale(1, 1),
			ClipsDescendants: true,
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			0: create("ImageLabel")({
				Name: "PetFrame",
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Image: Assets.petFrame,
				ImageColor3: WHITE,
				ScaleType: Enum.ScaleType.Slice,
				SliceCenter: new Rect(160, 160, 864, 864),
				SliceScale: 1,
				ZIndex: 1,
				0: create("UIGradient")({ Color: background, Rotation: () => record()?.Variant === "Rainbow" ? 35 : 90 }),
			}),
			1: create("ImageLabel")({
				Name: "Pattern",
				Size: UDim2.fromScale(0.9, 0.9),
				Position: UDim2.fromScale(0.5, 0.48),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Image: Assets.pattern,
				ImageColor3: WHITE,
				ImageTransparency: 0.12,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 2,
				0: create("UIGradient")({ Color: () => record()?.Variant === "Rainbow" ? Theme.gradients.rainbow : rarityGradient(rarityColor()), Rotation: 90 }),
			}),
			2: cardOutline,
			3: viewport,
			13: petIcon,
			11: shine,
			4: petNameLabel,
			5: create("TextLabel")({
				Name: "Power",
				Size: UDim2.fromScale(0.92, 0.15),
				Position: UDim2.fromScale(0.5, 0.94),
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
				Size: UDim2.fromScale(0.46, 0.12),
				Position: UDim2.fromScale(0.5, 0.035),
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
				Size: UDim2.fromScale(0.14, 0.14),
				Position: UDim2.fromScale(0.035, 0.035),
				BackgroundTransparency: 1,
				Image: Assets.lock,
				ImageColor3: WHITE,
				ScaleType: Enum.ScaleType.Fit,
				Visible: () => record()?.Locked === true,
				ZIndex: 2,
				0: usePop(() => record()?.Locked === true),
			}),
			8: create("ImageLabel")({
				Name: "EquippedCheck",
				Size: UDim2.fromScale(0.19, 0.19),
				Position: UDim2.fromScale(0.965, 0.035),
				AnchorPoint: new Vector2(1, 0),
				BackgroundTransparency: 1,
				Image: Assets.petEquipped,
				ImageColor3: WHITE,
				ScaleType: Enum.ScaleType.Fit,
				Visible: () => record()?.Equipped === true,
				ZIndex: 4,
				0: usePop(() => record()?.Equipped === true),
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
				1: create("ImageLabel")({
					Name: "DeleteIcon",
					Size: UDim2.fromScale(0.34, 0.34),
					Position: UDim2.fromScale(0.5, 0.5),
					AnchorPoint: new Vector2(0.5, 0.5),
					BackgroundTransparency: 1,
					Image: Assets.petDelete,
					ImageColor3: WHITE,
					ScaleType: Enum.ScaleType.Fit,
					ZIndex: 3,
				}),
			}),
			12: create("TextLabel")({
				Name: "ShinyBadge", Size: UDim2.fromScale(0.33, 0.14),
				Position: UDim2.fromScale(0.965, 0.2), AnchorPoint: new Vector2(1, 0),
				BackgroundTransparency: 1, Text: "SHINY", TextSize: 9,
				FontFace: Theme.fonts.display, TextColor3: WHITE,
				TextStrokeColor3: BLACK, TextStrokeTransparency: 0.25,
				0: create("UIGradient")({ Color: SHINY_GRADIENT, Rotation: 90 }),
				Visible: () => record()?.Shiny === true, ZIndex: 3,
			}),
			16: create("ImageLabel")({
				Name: "ShinyStar",
				Size: UDim2.fromOffset(25, 25),
				Position: UDim2.fromScale(0.965, 0.035),
				AnchorPoint: new Vector2(1, 0),
				BackgroundTransparency: 1,
				Image: Assets.shinyStar,
				ImageColor3: WHITE,
				ImageTransparency: 0,
				ScaleType: Enum.ScaleType.Fit,
				Visible: () => record()?.Shiny === true,
				ZIndex: 4,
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
			if (current) {
				const refreshExist = () => {
					tooltip.RefreshHolder("Exist");
					const latest = record();
					if (!tooltip.Template || !latest || existCache.get(existKey(latest))?.count !== undefined) return;

					// Retry transient throttling/DataStore failures while this tooltip is still open.
					task.delay(EXIST_RETRY_DELAY, () => {
						const retryRecord = record();
						if (tooltip.Template && retryRecord) requestExist(retryRecord, refreshExist);
					});
				};
				requestExist(current, refreshExist);
			}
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
			0: revealScale,
			1: card,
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
			Size: UDim2.fromOffset(124, 124),
			LayoutOrder: slot,
			BackgroundColor3: Color3.fromRGB(228, 238, 250),
			BackgroundTransparency: 0.15,
			BorderSizePixel: 0,
			0: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
			1: create("UIStroke")({ Color: Color3.fromRGB(135, 165, 200), Transparency: 0.35, Thickness: 2 }),
			4: create("ImageLabel")({
				Name: "Pattern",
				Size: UDim2.fromScale(0.88, 0.88),
				Position: UDim2.fromScale(0.5, 0.48),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Image: Assets.pattern,
				ImageColor3: Color3.fromRGB(145, 180, 220),
				ImageTransparency: 0.58,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 1,
			}),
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
		3: FeatureButton({
			name: "ClearSearch",
			size: UDim2.fromOffset(24, 24),
			position: new UDim2(1, 26, 0.5, 0),
			anchorPoint: new Vector2(1, 0.5),
			visible: () => query() !== "",
			faceTransparency: 1,
			lipHeight: 0,
			outlineThickness: 0,
			cornerRadius: 6,
			hoverScale: 1.1,
			pressScale: 0.9,
			content: create("TextLabel")({
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: "✕",
				TextSize: 18,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(125, 135, 155),
				ZIndex: 2,
			}),
			onClick: () => query(""),
		}),
	}) as TextBox;
	cleanup(searchBox.GetPropertyChangedSignal("Text").Connect(() => query(searchBox.Text)));
	effect(() => {
		if (query() === "" && searchBox.Text !== "") searchBox.Text = "";
	});

	const searchButton = makeIconButton("SearchToggle", "", UDim2.fromOffset(42, 42), Theme.gradients.blue, () => {
		const shouldShowSearch = !searchVisible();
		searchVisible(shouldShowSearch);
		if (shouldShowSearch) task.defer(() => searchBox.CaptureFocus());
		else { searchBox.ReleaseFocus(); searchBox.Text = ""; query(""); }
	}, { icon: "rbxassetid://107425053041789", iconSize: 26, position: new UDim2(1, -222, 0, 10), anchorPoint: new Vector2(1, 0), cornerRadius: 11 });
	bindHint(searchButton, "Search", () => "Find pets by name, rarity or variant.");

	const FILTER_OFF = new ColorSequence(Color3.fromRGB(160, 170, 190), Color3.fromRGB(105, 115, 140));
	const filterAll = makeIconButton("FilterAll", "ALL", UDim2.fromOffset(42, 42), () => quickFilter() === "All" ? Theme.gradients.blue : FILTER_OFF, () => quickFilter("All"), { layoutOrder: 1, cornerRadius: 9, textSize: 13 });
	const filterLocked = makeIconButton("FilterLocked", "", UDim2.fromOffset(42, 42), () => quickFilter() === "Locked" ? Theme.gradients.blue : FILTER_OFF, () => quickFilter(quickFilter() === "Locked" ? "All" : "Locked"), { icon: Assets.lock, iconSize: 24, layoutOrder: 2, cornerRadius: 9 });
	const filterShiny = makeIconButton("FilterShiny", "✦", UDim2.fromOffset(42, 42), () => quickFilter() === "Shiny" ? Theme.gradients.blue : FILTER_OFF, () => quickFilter(quickFilter() === "Shiny" ? "All" : "Shiny"), { layoutOrder: 3, cornerRadius: 9, textSize: 24 });
	bindHint(filterAll, "All Pets", () => "Show every pet in your inventory.");
	bindHint(filterLocked, "Locked Pets", () => "Only show pets you have locked.");
	bindHint(filterShiny, "Shiny Pets", () => "Only show shiny pets.");
	const filterButtons = create("Frame")({
		Name: "QuickFilters", Size: UDim2.fromOffset(134, 46), Position: new UDim2(1, -20, 0, 10),
		AnchorPoint: new Vector2(1, 0), BackgroundTransparency: 1,
		0: create("UIListLayout")({ FillDirection: Enum.FillDirection.Horizontal, HorizontalAlignment: Enum.HorizontalAlignment.Right, VerticalAlignment: Enum.VerticalAlignment.Center, Padding: new UDim(0, 4) }),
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
		Size: new UDim2(1, -40, 0, 136),
		Position: UDim2.fromOffset(20, 84),
		BackgroundTransparency: 1,
		0: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			Padding: new UDim(0, 16),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		1: equippedCards,
		2: emptyEquippedSlots,
	});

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
		Position: UDim2.fromOffset(24, 226),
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
	const inventory = create("ScrollingFrame")({
		Name: "OtherPetsGrid",
		Size: new UDim2(1, -36, 0, 318),
		Position: UDim2.fromOffset(18, 260),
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
			PaddingTop: new UDim(0, 12), PaddingBottom: new UDim(0, 14),
			PaddingLeft: new UDim(0, 14), PaddingRight: new UDim(0, 14),
		}),
		1: create("UIGridLayout")({
			CellSize: UDim2.fromOffset(140, 140),
			CellPadding: UDim2.fromOffset(14, 14),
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
		icon: "rbxassetid://129588950123343",
		iconSize: 30,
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
	const makeContextMenuButton = (name: string, text: () => string, onClick: () => void, disabled: () => boolean = () => false, layoutOrder = 0) => {
		const animation = useButtonAnimation(1.025, 0.96);
		const scale = create("UIScale")({ Scale: animation.scale });
		const button = create("Frame")({
			Name: name,
			Size: UDim2.fromOffset(184, 40),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			LayoutOrder: layoutOrder,
			ZIndex: 102,
			MouseEnter: animation.mouseEnter,
			MouseLeave: animation.mouseLeave,
			0: scale,
		});
		const face = create("TextButton")({
			Name: "Button",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			Text: "",
			AutoButtonColor: false,
			Active: true,
			Selectable: true,
			ZIndex: 103,
			InputBegan: (input: InputObject) => animation.inputBegan(input),
			Activated: () => {
				if (!disabled()) onClick();
			},
			0: create("TextLabel")({
				Name: "Label",
				Size: new UDim2(1, -42, 1, 0),
				Position: UDim2.fromOffset(14, 0),
				BackgroundTransparency: 1,
				Text: text,
				TextSize: 18,
				FontFace: Theme.fonts.bold,
				TextColor3: WHITE,
				TextXAlignment: Enum.TextXAlignment.Left,
				ZIndex: 104,
			}),
			1: create("ImageLabel")({
				Name: "RightArrow",
				Size: UDim2.fromOffset(17, 17),
				Position: new UDim2(1, -13, 0.5, 0),
				AnchorPoint: new Vector2(1, 0.5),
				BackgroundTransparency: 1,
				Image: Assets.rightArrow,
				ImageColor3: WHITE,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 104,
			}),
		});
		face.Parent = scale;
		cleanup(() => animation.idle());
		return button;
	};
	contextMenuScale = create("UIScale")({ Scale: 0.9 }) as UIScale;
	const contextMenuHoverAnimation = useButtonAnimation();
	const contextMenuHoverScale = create("UIScale")({ Scale: contextMenuHoverAnimation.scale }) as UIScale;
	contextMenuStroke = create("UIStroke")({ Color: Color3.fromRGB(8, 10, 14), Thickness: 2, Transparency: 0.12 });
	contextMenu = create("Frame")({
		Name: "PetContextMenu",
		Size: UDim2.fromOffset(0, 0),
		AutomaticSize: Enum.AutomaticSize.None,
		Visible: false,
		BackgroundColor3: Color3.fromRGB(17, 19, 24),
		BackgroundTransparency: 0.08,
		BorderSizePixel: 0,
		ZIndex: 100,
		0: create("UICorner")({ CornerRadius: new UDim(0, 11) }),
		1: contextMenuStroke,
		2: contextMenuScale,
		3: contextMenuHoverScale,
		4: contextMenuContent = create("Frame")({
			Name: "Content",
			Size: UDim2.fromOffset(0, 0),
			AutomaticSize: Enum.AutomaticSize.XY,
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			ZIndex: 101,
			0: create("UIPadding")({ PaddingTop: new UDim(0, 10), PaddingBottom: new UDim(0, 10), PaddingLeft: new UDim(0, 10), PaddingRight: new UDim(0, 10) }),
			1: create("UIListLayout")({ FillDirection: Enum.FillDirection.Vertical, HorizontalAlignment: Enum.HorizontalAlignment.Left, VerticalAlignment: Enum.VerticalAlignment.Center, Padding: new UDim(0, 6), SortOrder: Enum.SortOrder.LayoutOrder }),
			2: makeContextMenuButton("Lock", () => {
				const record = contextPetId() ? PetController.getPet(contextPetId()!) : undefined;
				return record?.Locked ? "Unlock" : "Lock";
			}, () => {
				const id = contextPetId();
				const record = id ? PetController.getPet(id) : undefined;
				if (id && record) PetController.setPetLocked(id, !record.Locked);
			}, () => false, 1),
			3: makeContextMenuButton("Delete", () => {
				const id = contextPetId();
				return id && confirmKey() === "CTX_DEL_" + id ? "Confirm Delete" : "Delete";
			}, deleteFromContext, () => {
				const id = contextPetId();
				const record = id ? PetController.getPet(id) : undefined;
				return !record || record.Locked || record.Equipped;
			}, 2),
			4: makeContextMenuButton("Equip", () => {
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
			}, 3),
		}),
	});
	cleanup(contextMenu!.MouseEnter.Connect(contextMenuHoverAnimation.mouseEnter));
	cleanup(contextMenu!.MouseLeave.Connect(contextMenuHoverAnimation.mouseLeave));
	cleanup(() => contextMenuHoverAnimation.idle());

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

	return Window({
		name: "PetsPanel",
		title: "PETS",
		size: UDim2.fromOffset(920, 720),
		isFully: true,
		background: false,
		shadow: false,
		visible: open,
		onClose: () => UiStore.close("pets"),
		instantClose: UiStore.isInstantClosing("pets"),
		content: leftPanel,
	});
}