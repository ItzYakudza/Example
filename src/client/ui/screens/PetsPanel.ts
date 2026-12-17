import { Players, RunService, UserInputService } from "@rbxts/services";
import { onFrame } from "client/ui/utils/frameLoop";
import { cleanup, create, derive, effect, source, values } from "@rbxts/vide";
import { PetController } from "client/controllers/PetController";
import { Network } from "shared/network/Network";
import { OverlayController } from "client/controllers/OverlayController";
import { fillViewport, PetViewport } from "client/controllers/pets/PetVisuals";
import { ShineEffect } from "client/ui/utils/ShineEffect";
import { Rainbow } from "client/ui/utils/Rainbow";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Window } from "client/ui/components/Window";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { Assets } from "client/ui/theme/Assets";
import {
	bestPetIds, getPet, getPetMultiplier, rarityRank,
} from "shared/config/Pets";
import type { PetRecord } from "shared/data/PetStacks";
import { formatCompact } from "shared/utils/FormatNumber";
import { Connector } from "shared/Connector";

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
const INVENTORY_COMPACT_COLUMNS = 4;
const INVENTORY_ROW_HEIGHT = 124;
const INVENTORY_VISIBLE_ROWS = 4;
/** Pet cards use the same staggered spring reveal as rebirth and upgrade cards. */
const CARD_REVEAL_DURATION = 0.28;
const CARD_REVEAL_STAGGER = 0.035;
const CARD_REVEAL_STAGGER_CAP = 8;
const EXIST_TTL = 60;
const EXIST_RETRY = 0.75;
const EXIST_RETRY_DELAY = 1;
const EXIST_REQUEST_TIMEOUT = 10;
const EXIST_CACHE_LIMIT = 512;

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
const existLifecycle = new Connector();

function cacheExist(key: string, value: { count: number | undefined; at: number }) {
	if (!existCache.has(key) && existCache.size() >= EXIST_CACHE_LIMIT) {
		let oldestKey: string | undefined;
		let oldestAt = math.huge;
		for (const [cachedKey, cached] of existCache) {
			if (cached.at < oldestAt) {
				oldestAt = cached.at;
				oldestKey = cachedKey;
			}
		}
		if (oldestKey !== undefined) existCache.delete(oldestKey);
	}
	existCache.set(key, value);
}

function titleCase(text: string): string {
	return string.upper(string.sub(text, 1, 1)) + string.lower(string.sub(text, 2));
}

function existKey(record: PetRecord): string {
	return record.PetId + ":" + (record.Variant ?? "Normal") + ":" + (record.Shiny ? "S" : "N");
}

/** Inventory stacks group identical unequipped pets; equipped instances remain individual. */
function stackKey(record: PetRecord): string {
	return existKey(record);
}

function requestExist(record: PetRecord, onUpdate: () => void): () => void {
	const key = existKey(record);
	const cached = existCache.get(key);
	const ttl = cached?.count !== undefined ? EXIST_TTL : EXIST_RETRY;
	if (cached && os.clock() - cached.at < ttl) {
		onUpdate();
		return () => {};
	}

	// Several cards can request the same pet variant at once. Join the existing
	// request instead of dropping the second card's refresh callback.
	const pending = existPending.get(key);
	if (pending) {
		pending.add(onUpdate);
		return () => pending.delete(onUpdate);
	}

	const subscribers = new Set<() => void>();
	subscribers.add(onUpdate);
	existPending.set(key, subscribers);
	let cancelRequest: () => void = () => {};
	const cancelTimeout = existLifecycle.delay(EXIST_REQUEST_TIMEOUT, () => {
		if (existPending.get(key) !== subscribers) return;
		existPending.delete(key);
		cacheExist(key, { count: undefined, at: os.clock() });
		cancelRequest();
		for (const subscriber of subscribers) subscriber();
		subscribers.clear();
	});
	cancelRequest = existLifecycle.spawn(() => {
		const [ok, count] = pcall(() =>
			Network.invokeServer("GetPetExist", record.PetId, record.Variant ?? "Normal", record.Shiny === true),
		);
		if (existPending.get(key) !== subscribers) return;
		cancelTimeout();
		existPending.delete(key);
		const resolvedCount = ok && typeIs(count, "number") && count >= 0 ? count as number : undefined;
		cacheExist(key, { count: resolvedCount, at: os.clock() });
		for (const subscriber of subscribers) subscriber();
		subscribers.clear();
	});
	return () => subscribers.delete(onUpdate);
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
	const iconSize = options?.iconSize ?? 23;
	const hasLabel = typeIs(text, "function") || text !== "";
	const contentChildren: Record<number, Instance> = {};
	if (options?.icon) {
		contentChildren[0] = create("ImageLabel")({
			Name: "Icon",
			Size: UDim2.fromOffset(iconSize, iconSize),
			Position: hasLabel ? UDim2.fromOffset(9, 0) : UDim2.fromScale(0.5, 0.5),
			AnchorPoint: hasLabel ? new Vector2(0, 0.5) : new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: options.icon,
			ImageColor3: WHITE,
			ScaleType: Enum.ScaleType.Fit,
			ZIndex: 2,
		});
	}
	if (hasLabel || !options?.icon) {
		contentChildren[1] = create("TextLabel")({
			Name: "Label",
			Size: options?.icon
				? new UDim2(1, -iconSize - 25, 1, 0)
				: UDim2.fromScale(1, 1),
			Position: options?.icon ? UDim2.fromOffset(iconSize + 16, 0) : UDim2.fromOffset(0, 0),
			BackgroundTransparency: 1,
			Text: text,
			TextSize: options?.textSize ?? 21,
			FontFace: Theme.fonts.display,
			TextColor3: WHITE,
			TextXAlignment: options?.icon ? Enum.TextXAlignment.Left : Enum.TextXAlignment.Center,
			ZIndex: 2,
			[0]: create("UIStroke")({ Color: BLACK, Thickness: 1.75, LineJoinMode: Enum.LineJoinMode.Bevel }),
		});
	}
	const content = create("Frame")({
		Name: "ButtonContent",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		ZIndex: 2,
		...contentChildren,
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
		cornerRadius: options?.cornerRadius ?? 12,
		lipHeight: 4,
		hoverScale: 1.045,
		pressScale: 0.93,
		content,
		onClick,
	});
}

export function PetsPanel() {
	const lifecycle = new Connector();
	cleanup(() => lifecycle.dispose());
	const open = UiStore.isOpen("pets");
	const equippedLimit = PetController.equippedLimit;
	const storageLimit = PetController.storageLimit;

	const query = source("");
	const gridMode = source(true);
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
	let contextAnchorScope = lifecycle.child();
	let contextMenuTweenScope = lifecycle.child();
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
	const visibleOtherIds = derive(() => {
		const q = string.lower(query());
		const filter = quickFilter();
		const stacks = new Map<string, PetRecord[]>();
		for (const record of otherPets()) {
			const key = stackKey(record);
			const stack = stacks.get(key) ?? [];
			stack.push(record);
			stacks.set(key, stack);
		}
		const representatives: PetRecord[] = [];
		for (const [, stack] of stacks) {
			const representative = stack[0];
			if (!matchesQuery(representative, q)) continue;
			if (filter === "Locked" && !stack.some(pet => pet.Locked)) continue;
			if (filter === "Shiny" && !representative.Shiny) continue;
			representatives.push(representative);
		}
		sortRecords(representatives, sortMode());
		return representatives.map(record => record.Id);
	});
	const bestAlreadyEquipped = derive(() => {
		const best = bestPetIds(allPets().filter((record) => !record.Locked), equippedLimit());
		return best.size() > 0 && best.every((id) => PetController.getPet(id)?.Equipped === true);
	});
	const teamFull = () => equipped().size() >= equippedLimit();
	const getStackRecords = (id: string): PetRecord[] => {
		const target = PetController.getPet(id);
		if (!target || target.Equipped) return target ? [target] : [];
		const key = stackKey(target);
		return otherPets().filter(record => stackKey(record) === key);
	};
	const isStackLocked = (id: string) => getStackRecords(id).some(record => record.Locked);
	const isChecked = (id: string) => getStackRecords(id).some(record => checkedIds().includes(record.Id));
	const deletableVisible = (): string[] => {
		const result: string[] = [];
		for (const id of visibleOtherIds()) {
			const stack = getStackRecords(id);
			if (stack.some(record => record.Locked || record.Equipped)) continue;
			for (const record of stack) result.push(record.Id);
		}
		return result;
	};

	function askConfirm(key: string): boolean {
		if (confirmKey() === key) {
			confirmToken++;
			confirmKey("");
			return true;
		}
		confirmKey(key);
		const token = ++confirmToken;
		lifecycle.delay(CONFIRM_SECONDS, () => {
			if (token === confirmToken) confirmKey("");
		});
		return false;
	}

	function getContextMenuScale() {
		if (!leftPanel) return 1;
		return leftPanel.AbsoluteSize.X / math.max(leftPanel.Size.X.Offset, 1);
	}

	function positionContextMenu(anchor: GuiObject, id: string, transition: number) {
		if (!contextMenu || !leftPanel || !contextMenuContent || !anchor.Parent) return false;
		const parentScale = getContextMenuScale();
		if (parentScale <= 0) return false;
		let contentSize = contextMenuContent.AbsoluteSize;
		if (contentSize.X <= 1 || contentSize.Y <= 1) {
			contentSize = new Vector2(184, 120);
			contextMenuContent.Size = UDim2.fromOffset(contentSize.X, contentSize.Y);
		}
		const menuScale = contextMenuScale?.Scale ?? 1;
		const measuredSize = contentSize.div(parentScale * math.max(menuScale, 0.01));
		contextMenu.Size = UDim2.fromOffset(math.ceil(measuredSize.X), math.ceil(measuredSize.Y));

		const anchorPosition = anchor.AbsolutePosition.sub(leftPanel.AbsolutePosition).div(parentScale);
		const anchorSize = anchor.AbsoluteSize.div(parentScale);
		const panelSize = leftPanel.AbsoluteSize.div(parentScale);
		const gap = 12;
		// The menu is always placed to the right of the pet card; the content frame
		// does not clip descendants, so the menu may extend beyond its right edge.
		const x = anchorPosition.X + anchorSize.X + gap;
		const y = math.clamp(
			anchorPosition.Y + anchorSize.Y * 0.5 - measuredSize.Y * 0.5,
			10,
			math.max(10, panelSize.Y - measuredSize.Y - 10),
		);
		const nextPosition = UDim2.fromOffset(x, y);
		const currentPosition = contextMenu.Position;
		if (
			currentPosition.X.Scale !== 0 ||
			currentPosition.Y.Scale !== 0 ||
			currentPosition.X.Offset !== x ||
			currentPosition.Y.Offset !== y
		) contextMenu.Position = nextPosition;

		if (transition === contextMenuTransition && contextPetId() === id && !contextMenu.Visible) {
			contextMenu.Visible = true;
			if (contextMenuScale) {
				contextMenuTweenScope.dispose();
				contextMenuTweenScope = lifecycle.child();
				contextMenuTweenScope.tween(contextMenuScale, new TweenInfo(0.09, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Scale: 1 });
			}
		}
		return true;
	}

	function closeContextMenu() {
		contextPetId(undefined);
		confirmKey("");
		contextMenuTransition++;
		contextAnchorScope.dispose();
		contextAnchorScope = lifecycle.child();
		contextMenuTweenScope.dispose();
		contextMenuTweenScope = lifecycle.child();
		if (contextMenu) contextMenu.Visible = false;
	}

	// Any left click outside the context menu dismisses it, including clicks on
	// other UI elements. Query the actual GUI hit targets instead of comparing the
	// menu's outer rectangle: nested UIScales can make child button hitboxes exceed
	// that rectangle, which would otherwise close the menu before Activated fires.
	lifecycle.connect(UserInputService.InputBegan, input => {
		if (input.UserInputType !== Enum.UserInputType.MouseButton1 || !contextMenu?.Visible) return;
		const playerGui = Players.LocalPlayer?.FindFirstChildOfClass("PlayerGui") as PlayerGui | undefined;
		if (!playerGui) {
			closeContextMenu();
			return;
		}
		const hitTargets = playerGui.GetGuiObjectsAtPosition(input.Position.X, input.Position.Y);
		const insideMenu = hitTargets.some(target => target === contextMenu || target.IsDescendantOf(contextMenu!));
		if (!insideMenu) closeContextMenu();
	});

	effect(() => {
		if (!open()) {
			closeContextMenu();
			contextPetId(undefined);
			confirmKey("");
			actionMode("Equip");
			checkedIds([]);
			firstVisibleRow(0);
		}
	});

	function openContextMenu(id: string, anchor: GuiObject, toggleIfAlreadyOpen = true) {
		if (!contextMenu || !leftPanel || !contextMenuContent) return;
		if (contextPetId() === id && contextMenu.Visible) {
			if (toggleIfAlreadyOpen) closeContextMenu();
			return;
		}
		contextPetId(id);
		confirmKey("");
		const transition = ++contextMenuTransition;
		contextAnchorScope.dispose();
		contextAnchorScope = lifecycle.child();
		contextAnchorScope.once(anchor.Destroying, closeContextMenu);
		contextMenuTweenScope.dispose();
		contextMenuTweenScope = lifecycle.child();
		contextMenu.Visible = false;
		if (contextMenuScale) contextMenuScale.Scale = 0.9;
		contextAnchorScope.add(onFrame(() => {
			if (transition !== contextMenuTransition || contextPetId() !== id) return;
			if (!anchor.Parent || !leftPanel || !anchor.IsDescendantOf(leftPanel)) {
				closeContextMenu();
				return;
			}
			// Reposition directly each frame. No tween is used while the card moves,
			// scrolls, or its layout changes.
			positionContextMenu(anchor, id, transition);
		}));
	}

	function deleteFromContext() {
		const id = contextPetId();
		const record = id ? PetController.getPet(id) : undefined;
		if (!id || !record || record.Equipped) return;
		const stack = getStackRecords(id);
		if (stack.some(pet => pet.Locked || pet.Equipped)) return;
		if (!askConfirm("CTX_DEL_" + id)) return;
		PetController.deletePets(stack.map(pet => pet.Id));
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
		const stack = getStackRecords(id);
		if (mode === "Lock") {
			const locked = stack.some(pet => pet.Locked);
			PetController.setStackLocked(stackKey(stack[0]), !locked);
			return;
		}
		if (mode === "Delete") {
			if (stack.some(pet => pet.Locked || pet.Equipped)) return;
			const current = checkedIds();
			const stackIds = stack.map(pet => pet.Id);
			const allSelected = stackIds.every(petId => current.includes(petId));
			checkedIds(allSelected ? current.filter(other => !stackIds.includes(other)) : [...current.filter(other => !stackIds.includes(other)), ...stackIds]);
			confirmKey("");
			return;
		}
		PetController.setEquipped(id, !record.Equipped);
	}

	/** Small status badges use a short, restrained scale tween. */
	function usePop(active: () => boolean): UIScale {
		const ui = create("UIScale")({ Scale: active() ? 1 : 0 }) as UIScale;
		let tweenScope = new Connector();
		let previous = active();
		effect(() => {
			const now = active();
			if (now === previous) return;
			previous = now;
			tweenScope.dispose();
			tweenScope = new Connector();
			if (now) ui.Scale = 0;
			tweenScope.tween(ui, new TweenInfo(0.14, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Scale: now ? 1 : 0 });
		});
		cleanup(() => tweenScope.dispose());
		return ui;
	}


	function Card(id: string, index: () => number, equippedCard = false) {
		const record = () => PetController.getPet(id);
		const definition = () => {
			const current = record();
			return current ? getPet(current.PetId) : undefined;
		};
		const rarityGradient = () => {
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
		const stackCount = () => equippedCard ? 1 : getStackRecords(id).size();
		const stackLocked = () => equippedCard ? record()?.Locked === true : isStackLocked(id);
		const deleteBlocked = () => actionMode() === "Delete" && (stackLocked() || record()?.Equipped === true);
		const cardSize = equippedCard ? 124 : 152;
		const viewportSize = equippedCard ? 76 : 88;

		// Reveal motion is separate from hover/press scaling so both animations remain independent.
		const revealProgress = source(0);
		const revealScale = create("UIScale")({ Scale: () => backOut(revealProgress()) });
		let card: Frame | undefined;
		let slot: Frame | undefined;
		let alive = true;
		let entered = false;
		let hovered = false;
		let pressed = false;
		let suppressTouchActivation = false;
		let touchActivationVersion = 0;
		const cardScale = create("UIScale")({ Scale: 1 }) as UIScale;
		let scaleTweenScope = new Connector();
		const animateCardScale = (target: number, duration = 0.13) => {
			scaleTweenScope.dispose();
			scaleTweenScope = new Connector();
			scaleTweenScope.tween(
				cardScale,
				new TweenInfo(duration, Enum.EasingStyle.Quint, Enum.EasingDirection.Out),
				{ Scale: target },
			);
		};
		const retarget = () => {
			if (slot) slot.ZIndex = pressed || hovered ? 3 : isSelected() ? 2 : 1;
			if (!entered) return;
			animateCardScale(pressed ? 0.94 : hovered ? 1.065 : isSelected() ? 1.02 : 1, pressed ? 0.075 : hovered ? 0.15 : 0.13);
		};
		cleanup(() => {
			alive = false;
			scaleTweenScope.dispose();
		});
		const revealDelay = math.min(math.max(index() - 1, 0), CARD_REVEAL_STAGGER_CAP) * CARD_REVEAL_STAGGER;
		lifecycle.delay(revealDelay, () => {
			if (!alive) return;
			entered = true;
			const startedAt = os.clock();
			lifecycle.spawn(() => {
				while (alive && lifecycle.isConnected()) {
					const alpha = math.clamp((os.clock() - startedAt) / CARD_REVEAL_DURATION, 0, 1);
					revealProgress(1 - math.pow(1 - alpha, 2));
					if (alpha >= 1) break;
					RunService.RenderStepped.Wait();
				}
				if (alive && lifecycle.isConnected()) revealProgress(1);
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
			onPressStart: (input) => {
				pressed = true;
				retarget();
				if (input.UserInputType === Enum.UserInputType.Touch && card) {
					// On touch devices the first tap only opens the context menu.
					// Do not let FeatureButton.Activated equip, unequip, lock or delete.
					suppressTouchActivation = true;
					const version = ++touchActivationVersion;
					lifecycle.delay(1, () => {
						if (version === touchActivationVersion) suppressTouchActivation = false;
					});
					openContextMenu(id, action, false);
				}
			},
			onPressEnd: () => { pressed = false; retarget(); },
			onClick: () => {
				if (suppressTouchActivation) {
					suppressTouchActivation = false;
					touchActivationVersion++;
					return;
				}
				onCardClick(id);
			},
		});
		action.ZIndex = 4;
		const faceButton = action.FindFirstChild("FaceButton", true) as TextButton | undefined;
		if (faceButton) {
			cleanup(faceButton.MouseButton2Click.Connect(() => {
				openContextMenu(id, action);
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
			const row = math.floor(math.max(index() - 1, 0) / (gridMode() ? INVENTORY_COLUMNS : INVENTORY_COMPACT_COLUMNS));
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


		card = create("Frame")({
			Name: "PetCard",
			AnchorPoint: new Vector2(0.5, 0.5),
			Position: () => new UDim2(0.5, 0, 0.5, 8 * (1 - quintOut(math.clamp(revealProgress(), 0, 1)))),
			Rotation: () => (index() % 2 === 0 ? -4 : 4) * (1 - backOut(revealProgress())),
			Size: UDim2.fromScale(1, 1),
			// Let the hover/press scale extend beyond the grid cell instead of clipping the enlarged card.
			ClipsDescendants: false,
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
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
				ZIndex: 0,
				0: create("UIGradient")({ Color: rarityGradient, Rotation: 90 }),
			}),
			3: viewport,
			13: petIcon,
			11: shine,
			5: create("TextLabel")({
				Name: "Power",
				Size: UDim2.fromScale(0.85, 0.24),
				Position: new UDim2(0.5, 0, 1, -4),
				AnchorPoint: new Vector2(0.5, 1),
				BackgroundTransparency: 1,
				Text: () => {
					const current = record();
					return current ? "x" + formatCompact(getPetMultiplier(current)) : "";
				},
				TextSize: equippedCard ? 28 : 31,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				TextXAlignment: Enum.TextXAlignment.Right,
				ZIndex: 2,
				0: create("UIStroke")({ Color: BLACK, Thickness: 2.5, LineJoinMode: Enum.LineJoinMode.Bevel }),
			}),

			6: create("TextLabel")({
				Name: "Count",
				Size: UDim2.fromOffset(48, 25),
				Position: new UDim2(1, -7, 0, 7),
				AnchorPoint: new Vector2(1, 0),
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				Text: () => stackCount() > 1 ? "x" + formatCompact(stackCount()) : "",
				TextSize: 21,
				FontFace: Theme.fonts.display,
				TextColor3: WHITE,
				Visible: () => stackCount() > 1,
				ZIndex: 3,
				0: create("UIStroke")({ Color: BLACK, Thickness: 2, LineJoinMode: Enum.LineJoinMode.Bevel }),
			}),

			7: create("ImageLabel")({
				Name: "LockBadge",
				Size: UDim2.fromScale(0.14, 0.14),
				Position: UDim2.fromScale(0.035, 0.035),
				BackgroundTransparency: 1,
				Image: Assets.lock,
				ImageColor3: WHITE,
				ScaleType: Enum.ScaleType.Fit,
				Visible: () => stackLocked(),
				ZIndex: 2,
				0: usePop(() => stackLocked()),
			}),

			9: create("ImageLabel")({
				Name: "DeleteOverlay",
				Size: UDim2.fromScale(0.34, 0.34),
				Position: UDim2.fromScale(0.5, 0.5),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Image: Assets.petDelete,
				ImageColor3: WHITE,
				ScaleType: Enum.ScaleType.Fit,
				Visible: () => isChecked(id),
				ZIndex: 3,
			}),

			10: action,
			15: cardScale,
		});

		let cancelExistRequest: (() => void) | undefined;
		const overlay = OverlayController.Bind(action, (tooltip) => {
			const current = record();
			const def = definition();
			const variant = current?.Variant ?? "Normal";

			tooltip.AddBlock("Title", def?.Name ?? "Unknown", { textSize: 30, strokeThickness: 0, textColor: Color3.fromRGB(40, 40, 40) });
			tooltip.AddBlock("Rarity", def ? titleCase(def.Rarity) : "Unknown", { textSize: 20, strokeThickness: 3, strokeColor: Color3.fromRGB(0, 0, 0), textColor: WHITE, gradient: rarityGradient() });
			tooltip.AddBlock("Variant", "", { textSize: 20, textColor: WHITE, strokeThickness: 3, strokeColor: BLACK, rainbow: variant === "Rainbow", gradient: variant === "Gold" ? GOLD_GRADIENT : undefined });
			tooltip.AddBlock("Shiny", "", { textSize: 20, textColor: WHITE, gradient: SHINY_GRADIENT, textShine: current?.Shiny === true, shineAnimation: current?.Shiny === true });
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
					lifecycle.delay(EXIST_RETRY_DELAY, () => {
						const retryRecord = record();
						if (tooltip.Template && retryRecord) cancelExistRequest = requestExist(retryRecord, refreshExist);
					});
				};
				cancelExistRequest = requestExist(current, refreshExist);
			}
		});
		overlay.SetBackgroundColor(Color3.fromRGB(255, 255, 255));
		overlay.SetBackgroundGradient(Color3.fromRGB(222, 228, 244));
		overlay.SetShadowEnabled(false);
		overlay.SetTextOutlineColor(Color3.fromRGB(0, 0, 0));
		overlay.SetRarityColor(rarityGradient().Keypoints[1].Value);
		cleanup(() => {
			cancelExistRequest?.();
			overlay.Destroy();
		});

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
			LayoutOrder: 1000 + slot,
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			2: create("ImageLabel")({
				Name: "Pattern",
				Size: UDim2.fromScale(0.88, 0.88),
				Position: UDim2.fromScale(0.5, 0.48),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Image: Assets.pattern,
				ImageColor3: Color3.fromRGB(145, 180, 220),
				ImageTransparency: 0.58,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 0,
			}),
		}),
	);
	const otherCards = values(derive(() => open() ? visibleOtherIds() : []), (id, index) => Card(id, index, false));

	// ---- search and toolbar ----
	const searchBox = create("TextBox")({
		Name: "SearchInput",
		Size: UDim2.fromOffset(286, 46),
		Position: UDim2.fromOffset(318, 10),
		BackgroundColor3: Color3.fromRGB(247, 250, 255),
		BorderSizePixel: 0,
		Visible: true,
		ClearTextOnFocus: false,
		PlaceholderText: "Search pets, rarity or variant",
		PlaceholderColor3: Color3.fromRGB(135, 148, 170),
		Text: "",
		TextColor3: Color3.fromRGB(35, 48, 70),
		TextStrokeTransparency: 1,
		TextSize: 19,
		FontFace: Theme.fonts.bold,
		TextXAlignment: Enum.TextXAlignment.Left,
		ZIndex: 2,
		0: create("UICorner")({ CornerRadius: new UDim(0, 15) }),
		1: create("UIStroke")({ Color: Color3.fromRGB(30, 43, 65), Thickness: 2.5, LineJoinMode: Enum.LineJoinMode.Bevel }),
		2: create("UIPadding")({
			PaddingLeft: new UDim(0, 42),
			PaddingRight: new UDim(0, 38),
		}),
		3: create("Frame")({
			Name: "SearchIcon",
			Size: UDim2.fromOffset(17, 17),
			Position: UDim2.fromOffset(14, 23),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			ZIndex: 3,
			0: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			1: create("UIStroke")({ Color: Color3.fromRGB(80, 100, 130), Thickness: 2 }),
			2: create("Frame")({
				Name: "Handle",
				Size: UDim2.fromOffset(7, 2.5),
				Position: UDim2.fromOffset(12, 13),
				Rotation: 45,
				BackgroundColor3: Color3.fromRGB(80, 100, 130),
				BorderSizePixel: 0,
				ZIndex: 3,
			}),
		}),
		4: create("TextButton")({
			Name: "ClearSearch",
			Size: UDim2.fromOffset(27, 27),
			Position: new UDim2(1, -9, 0.5, 0),
			AnchorPoint: new Vector2(1, 0.5),
			BackgroundColor3: Color3.fromRGB(226, 234, 247),
			BackgroundTransparency: 0,
			BorderSizePixel: 0,
			Text: "×",
			TextSize: 22,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(73, 91, 119),
			Visible: () => query().size() > 0,
			AutoButtonColor: false,
			ZIndex: 4,
			0: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			Activated: () => {
				searchBox.Text = "";
				query("");
			},
		}),
	});
	cleanup(searchBox.GetPropertyChangedSignal("Text").Connect(() => query(searchBox.Text)));
	effect(() => {
		if (query() === "" && searchBox.Text !== "") searchBox.Text = "";
	});
	// A hidden pet window must not leave its search box focused and swallow global hotkeys.
	effect(() => {
		if (!open() && searchBox.IsFocused()) searchBox.ReleaseFocus();
	});

	function bindToolbarHint(target: GuiObject, title: string) {
		const hint = OverlayController.Bind(target, (tooltip) => {
			tooltip.AddBlock("Title", title, {
				textSize: 20,
				strokeThickness: 0,
				textColor: BLACK,
			});
		});
		hint.SetBackgroundColor(WHITE);
		hint.SetShadowEnabled(false);
		cleanup(() => hint.Destroy());
	}

	const inactiveActionGradient = new ColorSequence(
		Color3.fromRGB(151, 169, 197),
		Color3.fromRGB(91, 111, 143),
	);

	function makeToolbarButton(
		name: string,
		icon: string,
		title: string,
		label: string,
		active: () => boolean,
		activeGradient: ColorSequence,
		onClick: () => void,
	) {
		const button = FeatureButton({
			name,
			text: label,
			icon,
			iconSize: 17,
			size: UDim2.fromOffset(78, 42),
			textSize: 11,
			textStrokeThickness: 1.5,
			gradient: () => active() ? activeGradient : inactiveActionGradient,
			outlineColor: OUTLINE,
			outlineThickness: 2,
			cornerRadius: 10,
			lipHeight: 3,
			hoverScale: 1.04,
			pressScale: 0.93,
			onClick,
		});
		bindToolbarHint(button, title);
		return button;
	}

	const toolbar = create("Frame")({
		Name: "PetToolbar",
		Size: UDim2.fromOffset(274, 52),
		Position: UDim2.fromOffset(0, 8),
		BackgroundColor3: Color3.fromRGB(239, 244, 253),
		BorderSizePixel: 0,
		ZIndex: 1,
		0: create("UICorner")({ CornerRadius: new UDim(0, 15) }),
		1: create("UIStroke")({ Color: Color3.fromRGB(30, 43, 65), Thickness: 2.5, LineJoinMode: Enum.LineJoinMode.Bevel }),
		2: create("UIPadding")({
			PaddingLeft: new UDim(0, 8),
			PaddingRight: new UDim(0, 8),
		}),
		3: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			Padding: new UDim(0, 5),
		}),
		4: makeToolbarButton("ToggleLocking", Assets.lock, "Toggle Locking", "LOCK", () => actionMode() === "Lock", Theme.gradients.blue, () => switchMode("Lock")),
		5: makeToolbarButton("ToggleGridMode", Assets.equipPets, "Toggle Grid Mode", "GRID", () => gridMode(), Theme.gradients.blue, () => gridMode(!gridMode())),
		7: makeToolbarButton("BulkDelete", Assets.petDelete, "Delete Pets", "DELETE", () => actionMode() === "Delete", Theme.gradients.red, () => {
			if (actionMode() !== "Delete") switchMode("Delete");
			else {
				const ids = checkedIds();
				if (ids.size() === 0) switchMode("Equip");
				else if (askConfirm("MULTI_DEL")) {
					PetController.deletePets(ids);
					switchMode("Equip");
				}
			}
		}),
	});

	// ---- team header ----
	const equippedTitle = create("Frame")({
		Name: "EquippedTitle",
		Size: new UDim2(1, -40, 0, 50),
		Position: UDim2.fromOffset(0, 0),
		BackgroundTransparency: 1,
		0: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			Padding: new UDim(0, 10),
		}),
		1: create("Frame")({
			Name: "LeftDivider",
			Size: UDim2.fromScale(0.28, 2 / 50),
			BackgroundColor3: Color3.fromRGB(185, 195, 210),
			BorderSizePixel: 0,
			0: create("UIGradient")({
				Transparency: new NumberSequence([
					new NumberSequenceKeypoint(0, 1),
					new NumberSequenceKeypoint(0.5, 0),
					new NumberSequenceKeypoint(1, 1),
				]),
			}),
		}),
		2: create("TextLabel")({
			Name: "TeamLabel",
			Size: UDim2.fromOffset(352, 50),
			BackgroundTransparency: 1,
			Text: () => "Your Team " + equipped().size() + "/" + equippedLimit(),
			TextSize: 40,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(40, 40, 40),
			TextXAlignment: Enum.TextXAlignment.Center,
		}),
		3: create("Frame")({
			Name: "RightDivider",
			Size: UDim2.fromScale(0.28, 2 / 50),
			BackgroundColor3: Color3.fromRGB(185, 195, 210),
			BorderSizePixel: 0,
			0: create("UIGradient")({
				Transparency: new NumberSequence([
					new NumberSequenceKeypoint(0, 1),
					new NumberSequenceKeypoint(0.5, 0),
					new NumberSequenceKeypoint(1, 1),
				]),
			}),
		}),
	});
	const equippedHolder = create("Frame")({
		Name: "EquippedPets",
		Size: new UDim2(1, 0, 0, 0),
		AutomaticSize: Enum.AutomaticSize.Y,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		0: create("UIPadding")({ PaddingLeft: new UDim(0, 42) }),
		1: create("UIGridLayout")({
			CellSize: UDim2.fromOffset(124, 124),
			CellPadding: UDim2.fromOffset(14, 14),
			FillDirection: Enum.FillDirection.Horizontal,
			FillDirectionMaxCells: () => gridMode() ? INVENTORY_COLUMNS : INVENTORY_COMPACT_COLUMNS,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		2: equippedCards,
		3: emptyEquippedSlots,
	});

	// ---- inventory banner: doubles as the mode indicator ----
	const bannerScale = create("UIScale")({ Scale: 1 }) as UIScale;
	let bannerTweenScope = new Connector();
	let bannerReady = false;
	effect(() => {
		actionMode();
		if (bannerReady) {
			bannerTweenScope.dispose();
			bannerTweenScope = new Connector();
			bannerScale.Scale = 1;
			bannerTweenScope.tween(bannerScale, new TweenInfo(0.12, Enum.EasingStyle.Quad, Enum.EasingDirection.Out, 0, true), { Scale: 1.035 });
		}
		bannerReady = true;
	});
	cleanup(() => bannerTweenScope.dispose());
	const selectAllButton = makeIconButton("SelectAll", () => deletableVisible().size() > 0 && deletableVisible().every((id) => isChecked(id)) ? "NONE" : "ALL", UDim2.fromOffset(62, 28), Theme.gradients.red, () => toggleSelectAll(), {
		position: new UDim2(1, 0, 0.5, 0), anchorPoint: new Vector2(1, 0.5), cornerRadius: 9, textSize: 14,
		visible: () => actionMode() === "Delete",
	});
	const otherDivider = create("Frame")({
		Name: "OtherPetsDivider",
		LayoutOrder: 3,
		Size: new UDim2(1, 0, 0, 18),
		BackgroundTransparency: 1,
		0: create("Frame")({
			Name: "DividerLine",
			Size: UDim2.fromScale(1, 2 / 18),
			BackgroundColor3: Color3.fromRGB(185, 195, 210),
			BorderSizePixel: 0,
			0: create("UIGradient")({
				Transparency: new NumberSequence([
					new NumberSequenceKeypoint(0, 1),
					new NumberSequenceKeypoint(0.5, 0),
					new NumberSequenceKeypoint(1, 1),
				]),
			}),
		}),
		1: selectAllButton,
	});
	const inventory = create("ScrollingFrame")({
		Name: "PetsScroll",
		Size: new UDim2(1, -20, 0, 510),
		Position: UDim2.fromOffset(10, 84),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ScrollBarThickness: 8,
		ScrollBarImageColor3: Color3.fromRGB(135, 150, 180),
		CanvasSize: UDim2.fromOffset(0, 0),
		AutomaticCanvasSize: Enum.AutomaticSize.Y,
		ScrollingDirection: Enum.ScrollingDirection.Y,
		ClipsDescendants: true,
		0: create("UIPadding")({
			PaddingTop: new UDim(0, 8), PaddingBottom: new UDim(0, 14),
			PaddingLeft: new UDim(0, 4), PaddingRight: new UDim(0, 4),
		}),
		1: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Vertical,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			SortOrder: Enum.SortOrder.LayoutOrder,
			Padding: new UDim(0, 12),
		}),
		2: equippedTitle,
		3: create("Frame")({
			Name: "EquippedSection",
			Size: new UDim2(1, 0, 0, 0),
			AutomaticSize: Enum.AutomaticSize.Y,
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			LayoutOrder: 2,
			0: equippedHolder,
		}),
		4: otherDivider,
		5: create("Frame")({
			Name: "InventorySection",
			LayoutOrder: 4,
			Size: new UDim2(1, 0, 0, 0),
			AutomaticSize: Enum.AutomaticSize.Y,
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			0: create("UIPadding")({ PaddingLeft: new UDim(0, 42) }),
			1: create("UIGridLayout")({
				CellSize: UDim2.fromOffset(152, 152),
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
				BackgroundTransparency: 1,
				Visible: () => visibleOtherIds().size() === 0,
				Text: () => otherPets().size() === 0 ? "No other pets yet\\nHatch eggs to collect more!" : "No pets match this filter\\nTry another search or filter",
				TextSize: 21,
				LineHeight: 1.15,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(125, 138, 160),
			}),
		}),
	}) as ScrollingFrame;
	cleanup(inventory.GetPropertyChangedSignal("CanvasPosition").Connect(() => {
		firstVisibleRow(math.max(0, math.floor((inventory.CanvasPosition.Y - 5) / INVENTORY_ROW_HEIGHT)));
	}));

	// ---- bottom action dock ----
	const actionDock = create("Frame")({
		Name: "ActionDock",
		Size: UDim2.fromOffset(500, 66),
		Position: UDim2.fromOffset(5, 34),
		AnchorPoint: new Vector2(0, 0.5),
		BackgroundColor3: Color3.fromRGB(239, 244, 253),
		BorderSizePixel: 0,
		ZIndex: 0,
		0: create("UICorner")({ CornerRadius: new UDim(0, 15) }),
		1: create("UIStroke")({ Color: Color3.fromRGB(30, 43, 65), Thickness: 2.5, LineJoinMode: Enum.LineJoinMode.Bevel }),
	});
	const equipBestButton = FeatureButton({
		name: "EquipBestToggle",
		text: () => bestAlreadyEquipped() ? "UNEQUIP ALL" : "EQUIP BEST",
		size: UDim2.fromOffset(210, 56),
		position: UDim2.fromOffset(132, 34),
		anchorPoint: new Vector2(0.5, 0.5),
		textSize: 25,
		textStrokeThickness: 1.8,
		cornerRadius: 12,
		outlineThickness: 2.5,
		lipHeight: 4,
		hoverScale: 1.04,
		pressScale: 0.93,
		gradient: () => bestAlreadyEquipped() ? Theme.gradients.red : Theme.gradients.green,
		onClick: () => {
			if (bestAlreadyEquipped()) PetController.unequipAll();
			else PetController.equipBest();
		},
	});
	const bulkDeleteButton = makeIconButton(
		"BulkDelete",
		() => actionMode() !== "Delete" ? "DEL" : checkedIds().size() === 0 ? "DONE" : confirmKey() === "MULTI_DEL" ? "SURE?" : "DEL " + checkedIds().size(),
		UDim2.fromOffset(70, 56),
		Theme.gradients.red,
		() => {
			if (actionMode() !== "Delete") { switchMode("Delete"); return; }
			const ids = checkedIds();
			if (ids.size() === 0) { switchMode("Equip"); return; }
			if (!askConfirm("MULTI_DEL")) return;
			PetController.deletePets(ids);
			switchMode("Equip");
		},
		{ icon: Assets.petDelete, iconSize: 20, position: UDim2.fromOffset(282, 34), anchorPoint: new Vector2(0.5, 0.5), cornerRadius: 11, textSize: 11 },
	);
	const sortButton = makeIconButton(
		"SortPets",
		() => sortMode() === "Power" ? "POWER" : sortMode() === "Rarity" ? "RARITY" : "NEWEST",
		UDim2.fromOffset(78, 56),
		Theme.gradients.blue,
		() => sortMode(SORT_MODES[(SORT_MODES.indexOf(sortMode()) + 1) % SORT_MODES.size()]),
		{ position: UDim2.fromOffset(362, 34), anchorPoint: new Vector2(0.5, 0.5), cornerRadius: 11, textSize: 12 },
	);
	const lockModeButton = makeIconButton(
		"LockPets",
		"",
		UDim2.fromOffset(58, 56),
		() => actionMode() === "Lock" ? Theme.gradients.blue : new ColorSequence(Color3.fromRGB(255, 220, 95), Color3.fromRGB(215, 145, 20)),
		() => switchMode("Lock"),
		{ icon: Assets.lock, position: UDim2.fromOffset(452, 34), anchorPoint: new Vector2(0.5, 0.5), cornerRadius: 11 },
	);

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
			BackgroundColor3: Color3.fromRGB(0, 0, 0),
			BackgroundTransparency: 0.35,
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
			0: create("UICorner")({ CornerRadius: new UDim(0, 7) }),
			1: create("UIPadding")({
				PaddingLeft: new UDim(0, 15),
				PaddingRight: new UDim(0, 10),
			}),
			2: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalAlignment: Enum.HorizontalAlignment.Left,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				Padding: new UDim(0, 0),
				SortOrder: Enum.SortOrder.LayoutOrder,
			}),
			3: create("ImageLabel")({
				Name: "Arrow",
				Size: UDim2.fromOffset(17, 17),
				Position: new UDim2(0, 15, 0.5, 0),
				AnchorPoint: new Vector2(0, 0.5),
				BackgroundTransparency: 1,
				Image: Assets.rightArrow,
				ImageColor3: WHITE,
				ScaleType: Enum.ScaleType.Fit,
				LayoutOrder: 0,
				ZIndex: 104,
			}),
			4: create("TextLabel")({
				Name: "Label",
				Size: UDim2.fromOffset(0, 0),
				AutomaticSize: Enum.AutomaticSize.XY,
				Position: UDim2.fromOffset(0, 0),
				AnchorPoint: new Vector2(0, 0.5),
				BackgroundTransparency: 1,
				Text: text,
				TextSize: 18,
				FontFace: Theme.fonts.bold,
				TextColor3: WHITE,
				TextXAlignment: Enum.TextXAlignment.Left,
				TextYAlignment: Enum.TextYAlignment.Center,
				TextWrapped: false,
				LayoutOrder: 1,
				ZIndex: 104,
			}),
		});
		face.Parent = button;
		cleanup(() => animation.idle());
		return button;
	};
	contextMenuScale = create("UIScale")({ Scale: 0.9 }) as UIScale;
	const contextMenuHoverAnimation = useButtonAnimation();
	const contextMenuHoverScale = create("UIScale")({ Scale: contextMenuHoverAnimation.scale }) as UIScale;
	contextMenu = create("Frame")({
		Name: "PetContextMenu",
		Size: UDim2.fromOffset(0, 0),
		AutomaticSize: Enum.AutomaticSize.None,
		Visible: false,
		Active: true,
		BackgroundColor3: WHITE,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ZIndex: 100,
		0: create("UICorner")({ CornerRadius: new UDim(0, 11) }),
		4: contextMenuContent = create("Frame")({
			Name: "Content",
			Size: UDim2.fromOffset(0, 0),
			AutomaticSize: Enum.AutomaticSize.XY,
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			ZIndex: 101,
			0: create("UIListLayout")({ FillDirection: Enum.FillDirection.Vertical, HorizontalAlignment: Enum.HorizontalAlignment.Left, VerticalAlignment: Enum.VerticalAlignment.Center, Padding: new UDim(0, 0), SortOrder: Enum.SortOrder.LayoutOrder }),
			1: contextMenuScale,
			2: contextMenuHoverScale,
			3: makeContextMenuButton("Lock", () => {
				const id = contextPetId();
				return id && isStackLocked(id) ? "Unlock" : "Lock";
			}, () => {
				const id = contextPetId();
				if (!id) return;
				const stack = getStackRecords(id);
				const locked = stack.some(pet => pet.Locked);
				PetController.setStackLocked(stackKey(stack[0]), !locked);
			}, () => false, 1),
			4: makeContextMenuButton("Delete", () => {
				const id = contextPetId();
				return id && confirmKey() === "CTX_DEL_" + id ? "Confirm Delete x" + getStackRecords(id).size() : "Delete";
			}, deleteFromContext, () => {
				const id = contextPetId();
				const record = id ? PetController.getPet(id) : undefined;
				return !record || isStackLocked(id!) || record.Equipped;
			}, 2),
			5: makeContextMenuButton("Equip", () => {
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
		0: actionDock,
		1: equipBestButton,
		2: bulkDeleteButton,
		3: sortButton,
		4: lockModeButton,
		5: equippedCounter,
		6: storageCounter,
	});

	const layer = Window({
		name: "PetsPanel",
		title: "PETS",
		size: UDim2.fromOffset(920, 720),
		isFully: true,
		backgroundColor: WHITE,
		shadow: false,
		visible: () => open() && !UiStore.isInstantClosing("pets")(),
		onClose: () => UiStore.close("pets"),
		instantClose: UiStore.isInstantClosing("pets"),
		contentSize: UDim2.fromOffset(920, 640),
		contentPosition: UDim2.fromOffset(0, 80),
		children: [toolbar, searchBox, inventory, bottomActions, contextMenu],
	});

	leftPanel = contextMenu.Parent as Frame;
	return layer;
}