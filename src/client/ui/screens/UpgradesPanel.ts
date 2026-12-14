import { tween } from "client/ui/utils/tween";
import { cleanup, create, effect, root, source } from "@rbxts/vide";
import { Players, TweenService, UserInputService } from "@rbxts/services";
import { getDevice } from "shared/utils/GetDevice";
import { UpgradeController } from "client/controllers/UpgradeController";
import { OverlayController } from "client/controllers/OverlayController";
import { SimButton } from "client/ui/components/SimButton";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { CounterDisplay } from "client/ui/components/CounterDisplay";
import { Price } from "client/ui/components/Price";
import { applyGemPriceGradient } from "client/ui/utils/priceStyles";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
import { getUpgrade, UpgradeDef } from "shared/config/Upgrades";
import {
	CATEGORY_UPGRADE_TREES,
	UPGRADE_CATEGORIES,
	categoryUpgradeKey,
	getUpgradeCategory,
	getUpgradeNode,
	MAIN_UPGRADE_TREE,
	MYSTERY_SLOTS,
	toRomanNumeral,
	upgradeTierCount,
	upgradeTierCost,
	upgradeTierTargets,
	UpgradeCategoryId,
	UpgradeTreeNode,
	countAffordableUpgradeNodes,
} from "shared/config/UpgradeTree";
import { formatCompact, formatGrouped } from "shared/utils/FormatNumber";
import { UpgradeProgress } from "shared/data/PlayerData";
import { Badge } from "client/ui/components/Badge";

// Строгие пропорции правильного Flat-Top шестиугольника (Width = Height * 2 / sqrt(3))
const HEX_HEIGHT = 175;
const HEX_WIDTH = math.round(HEX_HEIGHT * (2 / math.sqrt(3)));
const HEX_GAP = 2;

const UPGRADE_MOTION = {
	nodeRevealDuration: 0.28,
	purchaseEffectDuration: 0.45,
};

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

const NODE_WIDTH = HEX_WIDTH + 20;
const NODE_HEIGHT = HEX_HEIGHT + 24;
const CANVAS_PADDING = 72;
const STUD_TEXTURE = "rbxassetid://112234904981076";
const HEADER_HEIGHT = 0;
const MIN_ZOOM = 1.0;
const MAX_ZOOM = 3.0;
const INITIAL_ZOOM_BOOST = 1.15;
const UI_FONT = Font.fromEnum(Enum.Font.GothamBlack);

interface CanvasMetrics {
	width: number;
	height: number;
	minX: number;
	minY: number;
}

const HEX_EFFECTIVE_HEIGHT = HEX_HEIGHT + HEX_GAP;
const HEX_STEP_X = HEX_EFFECTIVE_HEIGHT * (math.sqrt(3) / 2);
const HEX_STEP_Y = HEX_EFFECTIVE_HEIGHT;

function axialToScreen(q: number, r: number): Vector2 {
	return new Vector2(HEX_STEP_X * q, HEX_STEP_Y * (r + q / 2));
}

/** Places every tile only at its explicitly configured axial coordinate. */
function calculateRadialPositions(nodes: readonly UpgradeTreeNode[]): Map<string, Vector2> {
	const positions = new Map<string, Vector2>();
	for (const node of nodes) {
		assert(node.Coord !== undefined, `[UpgradeTree] Missing Coord for ${node.Id}`);
		positions.set(node.Id, axialToScreen(node.Coord.q, node.Coord.r));
	}
	return positions;
}

function measureRadialTree(positions: Map<string, Vector2>, includeHub: boolean): CanvasMetrics {
	let minX = includeHub ? -NODE_WIDTH / 2 : 0;
	let minY = includeHub ? -NODE_HEIGHT / 2 : 0;
	let maxX = includeHub ? NODE_WIDTH / 2 : 0;
	let maxY = includeHub ? NODE_HEIGHT / 2 : 0;

	positions.forEach((position) => {
		minX = math.min(minX, position.X - NODE_WIDTH / 2);
		minY = math.min(minY, position.Y - NODE_HEIGHT / 2);
		maxX = math.max(maxX, position.X + NODE_WIDTH / 2);
		maxY = math.max(maxY, position.Y + NODE_HEIGHT / 2);
	});

	return {
		width: maxX - minX + CANVAS_PADDING * 2,
		height: maxY - minY + CANVAS_PADDING * 2,
		minX,
		minY,
	};
}

function nodeDataKey(node: UpgradeTreeNode): string {
	if (node.Type === "Category") return categoryUpgradeKey(node.Id as UpgradeCategoryId);
	return node.UpgradeId!;
}

function nodeTitle(node: UpgradeTreeNode): string {
	if (node.Type === "Category") return getUpgradeCategory(node.Id)?.Name ?? node.Id;
	const def = node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	if (!def) return node.Id;
	const nodeLevel = node.Level ?? 1;
	return string.upper(`${def.Name} ${toRomanNumeral(nodeLevel)}`);
}

function getNodeState(
	node: UpgradeTreeNode,
	active: () => boolean,
	gems: () => number | undefined,
	upgrades: () => UpgradeProgress | undefined,
) {
	const def: UpgradeDef | undefined =
		node.Type === "Upgrade" && node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	const categoryDef = node.Type === "Category" ? getUpgradeCategory(node.Id) : undefined;
	const nodeLevel = node.Level ?? 1;
	const tierTargets = def ? upgradeTierTargets(def.MaxLevel, def.TierCount) : [];
	const targetLevel = def ? (tierTargets[nodeLevel - 1] ?? node.TargetLevel ?? nodeLevel) : 1;
	const previousTargetLevel = nodeLevel === 1 ? 0 : (tierTargets[nodeLevel - 2] ?? targetLevel - 1);
	const tierCount = def ? upgradeTierCount(def.MaxLevel, def.TierCount) : 1;
	const dataKey = nodeDataKey(node);

	const parentNode = node.Parent ? getUpgradeNode(node.Parent) : undefined;
	const parentKey = parentNode ? nodeDataKey(parentNode) : undefined;

	const upgradeLevels = () => (upgrades() ?? {}) as Record<string, number | undefined>;

	const level = () => upgradeLevels()[dataKey] ?? 0;

	const availableCount = () =>
		categoryDef
			? countAffordableUpgradeNodes(upgrades() ?? {}, gems() ?? 0, node.Id as UpgradeCategoryId)
			: 0;

	const parentPurchased = () => {
		if (!parentNode) return true;
		return (
			(upgradeLevels()[parentKey!] ?? 0) >=
			(parentNode.Type === "Category" ? 1 : (parentNode.TargetLevel ?? parentNode.Level ?? 1))
		);
	};

	const purchased = () => (categoryDef ? parentPurchased() : targetLevel <= level());

	const tierProgress = () => {
		if (!def) return level();
		let progress = 0;
		for (const target of tierTargets) {
			if (level() >= target) progress++;
		}
		return progress;
	};

	const visible = () => active() && (purchased() || parentPurchased());

	const cost = () => {
		if (!def) return 0;
		return upgradeTierCost(def, nodeLevel, purchased() ? previousTargetLevel : level());
	};

	const canBuy = () => {
		if (!visible() || !parentPurchased() || (gems() ?? 0) < cost()) return false;
		if (categoryDef) return false;
		return def !== undefined && !purchased() && level() >= previousTargetLevel && level() < targetLevel;
	};

	const actionText = () => {
		if (categoryDef) return "OPEN MAP";
		if (purchased()) return "";
		if (!parentPurchased()) return "LOCKED";
		return "PURCHASE";
	};

	const status = () => {
		if (purchased()) return "";
		if (!parentPurchased()) return "PREREQUISITE REQUIRED";
		if ((gems() ?? 0) < cost()) return "";
		return categoryDef ? "AVAILABLE" : "READY TO PURCHASE";
	};

	const nodeStatus = () => {
		if (purchased()) return "";
		if (!parentPurchased()) return "LOCKED";
		return (gems() ?? 0) < cost() ? "NEED GEMS" : "READY";
	};

	const statusColor = () => {
		if (purchased()) return Color3.fromRGB(155, 160, 170);
		if (canBuy()) return Color3.fromRGB(130, 180, 140);
		if (!parentPurchased()) return Color3.fromRGB(180, 125, 125);
		return Color3.fromRGB(180, 155, 105);
	};

	const subtitle = () => {
		if (categoryDef) return categoryDef.Description;
		if (!def) return "";
		return purchased()
			? def.Describe(targetLevel)
			: def.Describe(level()) + "  →  " + def.Describe(targetLevel);
	};

	const categoryProgress = () => {
		if (!categoryDef) return "";
		const entries = CATEGORY_UPGRADE_TREES[node.Id as UpgradeCategoryId];
		const data = (upgrades() ?? {}) as Record<string, number | undefined>;
		let completed = 0;
		for (const entry of entries) {
			if (entry.Type !== "Upgrade" || !entry.UpgradeId || entry.TargetLevel === undefined) continue;
			if ((data[entry.UpgradeId] ?? 0) >= entry.TargetLevel) completed++;
		}
		return `${completed}/${entries.filter((entry) => entry.Type === "Upgrade").size()}`;
	};

	return {
		def,
		categoryDef,
		nodeLevel,
		targetLevel,
		previousTargetLevel,
		tierCount,
		tierProgress,
		categoryProgress,
		level,
		parentPurchased,
		purchased,
		visible,
		cost,
		canBuy,
		actionText,
		status,
		nodeStatus,
		statusColor,
		subtitle,
		gems,
		availableCount,
	};
}

function raiseZIndex(instance: Instance, value: 0 | 1 | 2) {
	if (instance.IsA("GuiObject")) instance.ZIndex = value;
}

/**
 * Идеально гладкий Flat-Top шестиугольник из 3 пересекающихся прямоугольников.
 * Никаких 96 полосок и никакой ряби при любом зуме!
 */
function createSolidHexLayer(
	name: string,
	height: number,
	color: Color3 | (() => Color3),
	transparency = 0,
	visible?: () => boolean,
	layer: 0 | 1 | 2 = 0,
) {
	// Для правильного шестиугольника с высотой H:
	// ширина центрального прямоугольника (сторона шестиугольника) = H / sqrt(3)
	const rectWidth = height / math.sqrt(3);
	const width = rectWidth * 2;
	const angles = [0, 60, -60];
	const parts: Record<number, Instance> = {};

	for (let i = 0; i < angles.size(); i++) {
		parts[i] = create("Frame")({
			Name: `Bar_${i}`,
			Size: UDim2.fromOffset(math.ceil(rectWidth), math.round(height)),
			Position: new UDim2(0.5, 0, 0.5, 0),
			AnchorPoint: new Vector2(0.5, 0.5),
			Rotation: angles[i],
			BackgroundColor3: color,
			BackgroundTransparency: transparency,
			BorderSizePixel: 0,
			ZIndex: layer,
		});
	}

	return create("Frame")({
		Name: name,
		Size: UDim2.fromOffset(math.round(width), math.round(height)),
		Position: new UDim2(0.5, 0, 0.5, 0),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		Visible: visible ?? true,
		ZIndex: layer,
		...parts,
	});
}

function createHexagon(
	name: string,
	_width: number,
	height: number,
	gradient: ColorSequence | (() => ColorSequence),
	_outline: Color3,
	_glow?: Color3,
	fillTransparency = 0,
) {
	const getFillColor = () => {
		const seq = typeIs(gradient, "function") ? gradient() : gradient;
		const first = seq.Keypoints[0].Value;
		const last = seq.Keypoints[seq.Keypoints.size() - 1].Value;
		return first.Lerp(last, 0.45);
	};

	return create("ImageLabel")({
		Name: name,
		Size: UDim2.fromOffset(math.round(height * (2 / math.sqrt(3))), height),
		Position: new UDim2(0.5, 0, 0.5, 0),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		Image: Assets.hexagonButton,
		ImageColor3: getFillColor,
		ImageTransparency: fillTransparency,
		ScaleType: Enum.ScaleType.Fit,
		ZIndex: 1,
	});
}

function UpgradeNodeCard(
	node: UpgradeTreeNode,
	state: ReturnType<typeof getNodeState>,
	position: Vector2,
	appearDelay: number,
	zoom: () => number,
	focusNode: (position: Vector2) => void,
	selectNode: (id: string | undefined) => void,
	canSelect: () => boolean,
	selectedCategoryForNode: (id: UpgradeCategoryId) => void,
	onAppearComplete: () => void,
) {
	const revealProgressTarget = source(0);
	const [revealProgress] = tween(revealProgressTarget, UPGRADE_MOTION.nodeRevealDuration);
	const buttonAnimation = useButtonAnimation();
	const isHovered = source(false);

	let alive = true;
	let wasVisible = false;
	let revealStarted = false;
	let revealCompleted = false;
	let generation = 0;

	cleanup(() => {
		alive = false;
		generation++;
	});

	effect(() => {
		const isVisible = state.visible();
		if (!isVisible) {
			wasVisible = false;
			generation++;
			revealStarted = false;
			revealCompleted = false;
			revealProgressTarget(0);
			return;
		}
		if (wasVisible) return;
		wasVisible = true;
		const token = ++generation;
		revealProgressTarget(0);
		task.delay(appearDelay, () => {
			if (!alive || token !== generation || !state.visible()) return;
			revealStarted = true;
			revealProgressTarget(1);
		});
	});

	effect(() => {
		const progress = revealProgress();
		if (!revealStarted || revealCompleted || progress < 0.98) return;
		revealCompleted = true;
		onAppearComplete();
	});

	const palette: Record<string, { icon: string; top: Color3; bottom: Color3; glow: Color3 }> = {
		ClickPower: {
			icon: Assets.clickButton,
			top: Color3.fromRGB(35, 190, 255),
			bottom: Color3.fromRGB(0, 112, 235),
			glow: Color3.fromRGB(120, 225, 255),
		},
		AutoClicker: {
			icon: Assets.clock,
			top: Color3.fromRGB(35, 190, 255),
			bottom: Color3.fromRGB(0, 112, 235),
			glow: Color3.fromRGB(120, 225, 255),
		},
		GemBoost: {
			icon: Assets.gem,
			top: Color3.fromRGB(35, 190, 255),
			bottom: Color3.fromRGB(0, 112, 235),
			glow: Color3.fromRGB(120, 225, 255),
		},
		RebirthSlots: {
			icon: Assets.rebirth,
			top: Color3.fromRGB(35, 190, 255),
			bottom: Color3.fromRGB(0, 112, 235),
			glow: Color3.fromRGB(120, 225, 255),
		},
		CritChance: {
			icon: Assets.crit,
			top: Color3.fromRGB(35, 190, 255),
			bottom: Color3.fromRGB(0, 112, 235),
			glow: Color3.fromRGB(120, 225, 255),
		},
		CritPower: {
			icon: Assets.dice,
			top: Color3.fromRGB(35, 190, 255),
			bottom: Color3.fromRGB(0, 112, 235),
			glow: Color3.fromRGB(120, 225, 255),
		},
		GemFinder: {
			icon: Assets.gem,
			top: Color3.fromRGB(35, 190, 255),
			bottom: Color3.fromRGB(0, 112, 235),
			glow: Color3.fromRGB(120, 225, 255),
		},
		EggOpenAmount: {
			icon: Assets.eggOpener,
			top: Color3.fromRGB(35, 190, 255),
			bottom: Color3.fromRGB(0, 112, 235),
			glow: Color3.fromRGB(120, 225, 255),
		},
		EquipPets: {
			icon: Assets.equipPets,
			top: Color3.fromRGB(70, 220, 145),
			bottom: Color3.fromRGB(20, 145, 85),
			glow: Color3.fromRGB(135, 255, 190),
		},
		PetStorage: {
			icon: Assets.petStorage,
			top: Color3.fromRGB(70, 220, 145),
			bottom: Color3.fromRGB(20, 145, 85),
			glow: Color3.fromRGB(135, 255, 190),
		},
	};

	const categoryPalette: Record<string, { icon: string; top: Color3; bottom: Color3; glow: Color3 }> = {
		Precision: {
			icon: Assets.crit,
			top: Color3.fromRGB(255, 190, 55),
			bottom: Color3.fromRGB(245, 112, 0),
			glow: Color3.fromRGB(255, 225, 125),
		},
		Fortune: {
			icon: Assets.gem,
			top: Color3.fromRGB(255, 190, 55),
			bottom: Color3.fromRGB(245, 112, 0),
			glow: Color3.fromRGB(255, 225, 125),
		},
		Pets: {
			icon: Assets.equipPets,
			top: Color3.fromRGB(255, 190, 55),
			bottom: Color3.fromRGB(245, 112, 0),
			glow: Color3.fromRGB(255, 225, 125),
		},
	};

	const colors =
		(node.Type === "Category" ? categoryPalette[node.Id] : palette[node.UpgradeId ?? ""]) ?? {
			icon: Assets.upgrades,
			top: Color3.fromRGB(35, 190, 255),
			bottom: Color3.fromRGB(0, 112, 235),
			glow: Color3.fromRGB(120, 225, 255),
		};

	const hexTop = () => colors.top;
	const hexBottom = () => colors.bottom;
	const nodeIcon = colors.icon;

	const selectButton = FeatureButton({
		name: "Select",
		size: UDim2.fromOffset(HEX_WIDTH, HEX_HEIGHT),
		position: new UDim2(0.5, 0, 0.5, 0),
		anchorPoint: new Vector2(0.5, 0.5),
		faceTransparency: 1,
		lipHeight: 0,
		outlineThickness: 0,
		hoverScale: 1,
		pressScale: 1,
		onClick: () => {
			if (!canSelect()) return;
			const touchInput = UserInputService.GetLastInputType() === Enum.UserInputType.Touch;
			selectNode(touchInput ? node.Id : undefined);
			if (node.Type === "Category") {
				selectedCategoryForNode(node.Id as UpgradeCategoryId);
			} else if (node.UpgradeId && node.Level && state.canBuy()) {
				UpgradeController.buy(node.Id);
				focusNode(position);
			}
		},
		onHoverChange: (hovered) => {
			isHovered(hovered);
			if (hovered) buttonAnimation.hover();
			else buttonAnimation.idle();
		},
		onPressStart: () => buttonAnimation.press(),
		onPressEnd: () => buttonAnimation.hover(),
	});

	selectButton.ZIndex = 2;

	const upgradeOverlay = OverlayController.Bind(selectButton, (overlay) => {
		overlay.AddBlock("Title", string.upper(nodeTitle(node)), {
			textSize: 26,
			textColor: Color3.fromRGB(255, 255, 255),
			font: Enum.Font.GothamBlack,
		});
		overlay.AddBlock("Div");
		overlay.AddBlock("Progress", "", {
			textSize: 17,
			textColor: Color3.fromRGB(245, 245, 245),
			font: Enum.Font.GothamBold,
		});
		overlay.AddBlock("Next", "", { textSize: 16, textColor: Color3.fromRGB(215, 215, 215) });
		overlay.AddIconTextBlock("Cost", "", Assets.gem, {
			textSize: 22,
			textColor: Color3.fromRGB(245, 245, 245),
			iconSize: 28,
			gradient: Theme.gradients.gems,
		});
		overlay.AddBlock("Requirement", "", { textSize: 14, textColor: Color3.fromRGB(190, 190, 190) });

		overlay.SetDynamicHolder("Progress", () =>
			node.Type === "Category"
				? state.categoryProgress()
				: "TIER " + state.tierProgress() + " / " + state.tierCount,
		);

		overlay.SetDynamicHolder("Next", () => {
			if (node.Type === "Category") return state.categoryDef?.Description ?? "";
			return state.def?.Describe(state.targetLevel) ?? "";
		});

		overlay.SetDynamicHolder("Cost", () => (node.Type === "Category" ? "FREE" : formatCompact(state.cost())));

		overlay.SetDynamicHolder("Requirement", () =>
			!state.purchased() && !state.canBuy() ? state.status() : "",
		);
	});
	upgradeOverlay.SetBackgroundColor(Color3.fromRGB(16, 20, 34));
	upgradeOverlay.SetOutlineColor(Color3.fromRGB(255, 255, 255));
	upgradeOverlay.SetRarityColor(colors.glow);

	cleanup(() => upgradeOverlay.Destroy());

	const availabilityBadge = Badge({
		name: "AvailableBadge",
		position: new UDim2(0.5, HEX_WIDTH * 0.28, 0.5, -HEX_HEIGHT * 0.28),
		anchorPoint: new Vector2(0.5, 0.5),
		value: () => {
			if (revealProgress() < 0.98) return false;
			return node.Type === "Category" ? state.availableCount() : state.canBuy();
		},
		textSize: 22,
		font: UI_FONT,
	});

	const nodeFrame = create("Frame")({
		Name: node.Id,
		Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: () =>
			UDim2.fromOffset(
				position.X + NODE_WIDTH / 2,
				position.Y + 8 * (1 - quintOut(math.clamp(revealProgress(), 0, 1))) + NODE_HEIGHT / 2,
			),
		BackgroundTransparency: 1,
		Visible: state.visible,
		ZIndex: () => (isHovered() ? 2 : 1),
		Rotation: () => 4 * (1 - backOut(revealProgress())),
		0: create("UIScale")({ Scale: () => backOut(revealProgress()) * buttonAnimation.scale() }),
		1: createHexagon(
			"Hexagon",
			HEX_WIDTH,
			HEX_HEIGHT,
			() => new ColorSequence(hexTop(), hexBottom()),
			node.Type === "Category" ? Color3.fromRGB(255, 225, 125) : Color3.fromRGB(145, 235, 255),
		),
		2: create("ImageLabel")({
			Name: "UpgradeIcon",
			Size: UDim2.fromOffset(64, 64),
			Position: new UDim2(0.5, 0, 0.5, -26),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: nodeIcon,
			ScaleType: Enum.ScaleType.Fit,
			ImageColor3: Color3.fromRGB(250, 250, 255),
		}),
		3: create("TextLabel")({
			Name: "UpgradeName",
			Size: UDim2.fromOffset(150, 34),
			Position: new UDim2(0.5, 0, 0.5, 22),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Text: nodeTitle(node),
			TextColor3: () => (state.parentPurchased() ? Color3.fromRGB(255, 255, 255) : Color3.fromRGB(165, 170, 185)),
			TextSize: 14,
			FontFace: UI_FONT,
			TextWrapped: true,
			TextXAlignment: Enum.TextXAlignment.Center,
			TextYAlignment: Enum.TextYAlignment.Center,
			0: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 1.5 }),
		}),
		4:
			node.Type === "Category"
				? create("TextLabel")({
						Name: "CategoryProgress",
						Size: UDim2.fromOffset(140, 30),
						Position: new UDim2(0.5, 0, 0.5, 46),
						AnchorPoint: new Vector2(0.5, 0.5),
						BackgroundTransparency: 1,
						Text: state.categoryProgress,
						TextColor3: Color3.fromRGB(245, 245, 255),
						TextSize: 19,
						FontFace: UI_FONT,
						TextXAlignment: Enum.TextXAlignment.Center,
						TextYAlignment: Enum.TextYAlignment.Center,
						0: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 1.5 }),
					})
				: applyGemPriceGradient(
						Price({
							name: "UpgradePrice",
											position: new UDim2(0.5, 0, 0.5, 48),
							icon: Assets.gem,
							value: () => (state.cost() === 0 ? 0 : formatCompact(state.cost())),
							height: 28,
							iconSize: 20,
							textSize: 16,
							color: () =>
								(state.gems() ?? 0) >= state.cost()
									? Color3.fromRGB(255, 255, 255)
									: Color3.fromRGB(255, 205, 205),
							strokeColor: Theme.colors.outline,
							visible: () => !state.purchased(),
						}),
						() => (state.gems() ?? 0) >= state.cost(),
					),
		5: createSolidHexLayer(
			"LockedShade",
			HEX_HEIGHT - 10,
			Color3.fromRGB(8, 10, 18),
			0.45,
			() => !state.parentPurchased(),
			2,
		),
		6: create("ImageLabel")({
			Name: "LockIcon",
			Size: UDim2.fromOffset(36, 36),
			Position: new UDim2(0.5, 0, 0.5, 0),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: Assets.lock,
			ScaleType: Enum.ScaleType.Fit,
			ImageTransparency: () => (state.parentPurchased() ? 1 : 0),
			ZIndex: 2,
		}),
		7: selectButton,
		8: availabilityBadge,
	});

	// Prepare purchase visuals once. Reactive scopes must never be created from the
	// level-change effect below, because PlayerDataStore updates can run it synchronously.
	const purchaseParticleTargets: Array<(value: number) => void> = [];
	for (let i = 0; i < 14; i++) {
		const size = 7 + (i % 3) * 3;
		const angle = (i / 14) * math.pi * 2;
		const distance = 58 + (i % 4) * 15;
		const particleTarget = source(0);
		const [particleProgress] = tween(particleTarget, UPGRADE_MOTION.purchaseEffectDuration);
		const particle = create("Frame")({
			Name: "UpgradeBurst",
			Visible: () => particleProgress() > 0 && particleProgress() < 1,
			Size: () => {
				const progress = particleProgress();
				const currentSize = size * (1 - 0.7 * progress);
				return UDim2.fromOffset(currentSize, currentSize);
			},
			AnchorPoint: new Vector2(0.5, 0.5),
			Position: () => {
				const progress = particleProgress();
				return UDim2.fromOffset(
					NODE_WIDTH / 2 + math.cos(angle) * distance * progress,
					NODE_HEIGHT / 2 + math.sin(angle) * distance * progress,
				);
			},
			BackgroundColor3: i % 3 === 0 ? Color3.fromRGB(255, 255, 255) : colors.top,
			BackgroundTransparency: particleProgress,
			BorderSizePixel: 0,
			Rotation: () => i * 19 + 150 * particleProgress(),
			ZIndex: 2,
		});
		particle.Parent = nodeFrame;
		create("UIStroke")({
			Thickness: 2,
			Transparency: particleProgress,
		}).Parent = particle;
		purchaseParticleTargets.push(particleTarget);
	}

	const textTarget = source(0);
	const [textProgress] = tween(textTarget, UPGRADE_MOTION.purchaseEffectDuration);
	const textVisible = source(false);
	const purchaseText = source("");
	const floatingText = create("TextLabel")({
		Name: "UpgradeFloatText",
		Visible: textVisible,
		BackgroundTransparency: 1,
		Size: UDim2.fromOffset(150, 34),
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: () =>
			UDim2.fromOffset(
				NODE_WIDTH / 2,
				NODE_HEIGHT / 2 - 8 + (8 - (NODE_HEIGHT / 2 - 8)) * textProgress(),
			),
		FontFace: UI_FONT,
		Text: purchaseText,
		TextColor3: node.Type === "Category" ? Color3.fromRGB(255, 226, 90) : Color3.fromRGB(255, 110, 110),
		TextSize: 20,
		TextTransparency: textProgress,
		TextStrokeColor3: Theme.colors.textOutline,
		TextStrokeTransparency: textProgress,
		ZIndex: 2,
	});
	floatingText.Parent = nodeFrame;

	let previousLevel = state.level();
	let dataInitialized = PlayerDataStore.isReady();

	effect(() => {
		const currentLevel = state.level();
		const isDataReady = PlayerDataStore.isReady();
		if (!isDataReady || !dataInitialized) {
			previousLevel = currentLevel;
			dataInitialized = isDataReady;
			return;
		}
		const def = state.def;
		if (def && previousLevel < state.targetLevel && currentLevel >= state.targetLevel) {
			const purchaseCost = upgradeTierCost(def, state.nodeLevel, previousLevel);
			revealProgressTarget(1.18);
			task.delay(0.2, () => {
				if (alive) revealProgressTarget(1);
			});

			for (const particleTarget of purchaseParticleTargets) particleTarget(1);
			purchaseText("-" + formatGrouped(purchaseCost));
			textVisible(true);
			textTarget(1);
			task.delay(0.5, () => {
				if (!alive) return;
				textVisible(false);
			});
		}
		previousLevel = currentLevel;
	});

	return nodeFrame;
}

function MysteryNodeCard(position: Vector2, visible: () => boolean, appearDelay = 0) {
	const revealProgressTarget = source(0);
	const [revealProgress] = tween(revealProgressTarget, UPGRADE_MOTION.nodeRevealDuration);

	let alive = true;
	let wasVisible = false;
	let revealGeneration = 0;

	cleanup(() => {
		alive = false;
	});

	effect(() => {
		const isVisible = visible();
		if (!isVisible) {
			wasVisible = false;
			revealGeneration++;
			revealProgressTarget(0);
			return;
		}
		if (wasVisible) return;
		wasVisible = true;
		const generation = ++revealGeneration;
		task.delay(appearDelay, () => {
			if (!alive || !visible() || generation !== revealGeneration) return;
			revealProgressTarget(1);
		});
	});

	return create("Frame")({
		Name: "MysteryUpgrade",
		Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: () =>
			UDim2.fromOffset(
				position.X + NODE_WIDTH / 2,
				position.Y + 8 * (1 - quintOut(math.clamp(revealProgress(), 0, 1))) + NODE_HEIGHT / 2,
			),
		BackgroundTransparency: 1,
		Visible: visible,
		ZIndex: 2,
		Rotation: () => -4 * (1 - backOut(revealProgress())),
		0: create("UIScale")({ Scale: () => backOut(revealProgress()) }),
		1: createHexagon(
			"MysteryHexagon",
			HEX_WIDTH,
			HEX_HEIGHT,
			new ColorSequence(Color3.fromRGB(36, 40, 54), Color3.fromRGB(22, 25, 36)),
			Color3.fromRGB(85, 90, 110),
			undefined,
			0,
		),
		2: create("TextLabel")({
			Name: "MysteryText",
			Size: UDim2.fromOffset(140, 70),
			Position: new UDim2(0.5, 0, 0.5, 0),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Text: "???",
			TextColor3: Color3.fromRGB(190, 195, 210),
			TextSize: 36,
			FontFace: UI_FONT,
			TextXAlignment: Enum.TextXAlignment.Center,
			TextYAlignment: Enum.TextYAlignment.Center,
			ZIndex: 2,
			0: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
		}),
	});
}

function buildMap(
	nodes: readonly UpgradeTreeNode[],
	active: () => boolean,
	selectNode: (id: string | undefined) => void,
	selectedCategoryForNode: (id: UpgradeCategoryId) => void,
	canSelect: () => boolean,
	onHubActivated: () => void,
	zoom: () => number,
	focusNode: (position: Vector2) => void,
	panX: () => number,
	panY: () => number,
) {
	const positions = calculateRadialPositions(nodes);
	let mapKey: "Main" | UpgradeCategoryId = "Main";
	if (nodes !== MAIN_UPGRADE_TREE) {
		for (const category of UPGRADE_CATEGORIES) {
			if (nodes === CATEGORY_UPGRADE_TREES[category.Id]) {
				mapKey = category.Id;
				break;
			}
		}
	}
	const mysterySlots = MYSTERY_SLOTS[mapKey];
	const isMainMap = mapKey === "Main";
	const hasHub = true;

	mysterySlots.forEach((slot, index) => {
		positions.set(`Mystery_${index}`, axialToScreen(slot.q, slot.r));
	});

	const metrics = measureRadialTree(positions, hasHub);
	const canvasScale = create("UIScale")({ Scale: zoom });
	const children: Record<number, Instance> = {
		0: canvasScale,
	};

	// Keep one reactive snapshot for the whole map instead of deep-copying player data
	// independently for every node.
	const readGems = PlayerDataStore.get<number>(["Gems"]);
	const gems = source<number | undefined>(readGems());
	effect(() => gems(readGems()));
	const readUpgrades = PlayerDataStore.get<UpgradeProgress>(["Upgrades"]);
	const upgrades = source<UpgradeProgress | undefined>(readUpgrades());
	effect(() => upgrades(readUpgrades()));

	const nodeStates = new Map<string, ReturnType<typeof getNodeState>>();
	for (const node of nodes) {
		nodeStates.set(node.Id, getNodeState(node, active, gems, upgrades));
	}

	const mysteryVisible = new Map<string, () => boolean>();
	const revealMystery = new Map<string, () => void>();

	for (const node of nodes) {
		const shown = source(false);
		const nodeState = nodeStates.get(node.Id);
		effect(() => {
			if (nodeState?.purchased()) shown(true);
		});
		mysteryVisible.set(node.Id, () => shown());
		revealMystery.set(node.Id, () => shown(true));
	}

	const rootPosition = Vector2.zero;
	const compareByPosition = (a: UpgradeTreeNode, b: UpgradeTreeNode): boolean => {
		const aDelta = (positions.get(a.Id) ?? Vector2.zero).sub(rootPosition);
		const bDelta = (positions.get(b.Id) ?? Vector2.zero).sub(rootPosition);
		if (math.abs(aDelta.Magnitude - bDelta.Magnitude) > 0.001) {
			return aDelta.Magnitude < bDelta.Magnitude;
		}
		const aAngle = (math.atan2(aDelta.Y, aDelta.X) + math.pi * 2) % (math.pi * 2);
		const bAngle = (math.atan2(bDelta.Y, bDelta.X) + math.pi * 2) % (math.pi * 2);
		if (math.abs(aAngle - bAngle) > 0.001) return aAngle < bAngle;
		return a.Id < b.Id;
	};

	// Stagger siblings together. Radial sorting of the whole map can put a child
	// or category before its prerequisite when the layout bends back toward the hub.
	const revealGroups = new Map<string, UpgradeTreeNode[]>();
	for (const node of nodes) {
		const groupKey = node.Parent ?? "";
		let siblings = revealGroups.get(groupKey);
		if (!siblings) {
			siblings = [];
			revealGroups.set(groupKey, siblings);
		}
		siblings.push(node);
	}

	const revealDelays = new Map<string, number>();
	revealGroups.forEach((siblings) => {
		const orderedSiblings = [...siblings];
		orderedSiblings.sort(compareByPosition);
		orderedSiblings.forEach((node, index) => {
			const stagger = orderedSiblings.size() <= 1 ? 0 : index / (orderedSiblings.size() - 1);
			revealDelays.set(node.Id, stagger * UPGRADE_MOTION.nodeRevealDuration);
		});
	});

	let nodeIndex = 100;

	if (hasHub) {
		const hubCenterX = CANVAS_PADDING - metrics.minX;
		const hubCenterY = CANVAS_PADDING - metrics.minY;
		let hubHovered = false;
		let hubPressed = false;
		let hubScaleTween: Tween | undefined;
		const hubScale = create("UIScale")({ Scale: 1 });
		const animateHub = () => {
			hubScaleTween?.Cancel();
			hubScaleTween?.Destroy();
			const scale = hubPressed ? 0.9 : hubHovered ? 1.06 : 1;
			hubScaleTween = TweenService.Create(
				hubScale,
				new TweenInfo(0.08, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
				{ Scale: scale },
			);
			hubScaleTween.Play();
		};
		const hubAction = FeatureButton({
			name: "HubAction",
			size: UDim2.fromOffset(HEX_WIDTH, HEX_HEIGHT),
			position: UDim2.fromScale(0.5, 0.5),
			anchorPoint: new Vector2(0.5, 0.5),
			faceTransparency: 1,
			lipHeight: 0,
			outlineThickness: 0,
			hoverScale: 1,
			pressScale: 1,
			onHoverChange: (hovered) => {
				hubHovered = hovered;
				animateHub();
			},
			onPressStart: () => {
				hubPressed = true;
				animateHub();
			},
			onPressEnd: () => {
				hubPressed = false;
				animateHub();
			},
			disabled: () => UiStore.isTransitioning(),
			content: create("TextLabel")({
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: isMainMap ? "X" : "Back",
				TextSize: isMainMap ? 56 : 30,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),
				TextStrokeColor3: Theme.colors.textOutline,
				TextStrokeTransparency: 0,
				ZIndex: 2,
			}),
			onClick: onHubActivated,
		});
		hubAction.ZIndex = 2;
		children[nodeIndex++] = create("Frame")({
			Name: "Hub",
			Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
			AnchorPoint: new Vector2(0.5, 0.5),
			Position: UDim2.fromOffset(hubCenterX, hubCenterY),
			BackgroundTransparency: 1,
			ZIndex: 2,
			0: createHexagon(
				"HubHexagon",
				HEX_WIDTH,
				HEX_HEIGHT,
				new ColorSequence(Color3.fromRGB(245, 55, 75), Color3.fromRGB(210, 15, 45)),
				Color3.fromRGB(255, 255, 255),
				undefined,
				0,
			),
			1: hubAction,
			2: hubScale,
		});
	}

	for (const node of nodes) {
		const center = positions.get(node.Id) ?? Vector2.zero;
		const state = nodeStates.get(node.Id)!;
		const x = CANVAS_PADDING + center.X - metrics.minX - NODE_WIDTH / 2;
		const y = CANVAS_PADDING + center.Y - metrics.minY - NODE_HEIGHT / 2;
		const nodePosition = new Vector2(x, y);

		children[nodeIndex] = UpgradeNodeCard(
			node,
			state,
			nodePosition,
			revealDelays.get(node.Id) ?? 0,
			zoom,
			focusNode,
			selectNode,
			canSelect,
			selectedCategoryForNode,
			() => revealMystery.get(node.Id)?.(),
		);
		nodeIndex++;

		if (node.Type === "Upgrade" && node.Parent) {
			const parentState = nodeStates.get(node.Parent);
			children[nodeIndex++] = MysteryNodeCard(
				nodePosition,
				() =>
					active() &&
					!state.visible() &&
					!state.purchased() &&
					(parentState?.visible() ?? false) &&
					!(parentState?.purchased() ?? false),
				(parentState ? (revealDelays.get(node.Parent!) ?? 0) : 0) + 0.12,
			);
		}
	}

	mysterySlots.forEach((slot, index) => {
		const center = positions.get(`Mystery_${index}`) ?? Vector2.zero;
		const x = CANVAS_PADDING + center.X - metrics.minX - NODE_WIDTH / 2;
		const y = CANVAS_PADDING + center.Y - metrics.minY - NODE_HEIGHT / 2;

		const triggerState = slot.unlockAfter ? nodeStates.get(slot.unlockAfter) : undefined;
		const isSlotVisible = () =>
			active() && (triggerState ? (mysteryVisible.get(slot.unlockAfter!)?.() ?? false) : true);
		const delay = slot.unlockAfter
			? (revealDelays.get(slot.unlockAfter) ?? 0) + 0.12
			: 0.15 + index * 0.05;

		children[nodeIndex++] = MysteryNodeCard(new Vector2(x, y), isSlotVisible, delay);
	});

	const canvas = create("Frame")({
		Name: "UpgradeCanvas",
		Size: UDim2.fromOffset(metrics.width, metrics.height),
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: () => new UDim2(0.5, panX(), 0.5, panY()),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ClipsDescendants: false,
		ZIndex: 1,
		...children,
	});

	return {
		canvas,
		width: metrics.width,
		height: metrics.height,
		rootX: CANVAS_PADDING + rootPosition.X - metrics.minX,
		rootY: CANVAS_PADDING + rootPosition.Y - metrics.minY,
	};
}

export function UpgradesPanel() {
	const open = UiStore.isOpen("upgrades");

	// Disable character controls and explicitly hide TouchGui while the upgrade tree is open.
	if (getDevice() === "Mobile") {
		const localPlayer = Players.LocalPlayer;
		const playerScripts = localPlayer.WaitForChild("PlayerScripts");
		const playerGui = localPlayer.WaitForChild("PlayerGui") as PlayerGui;
		type PlayerControls = {
			enabled?: boolean;
			disabled?: boolean;
			IsEnabled?: () => boolean;
			Disable: () => void;
			Enable: () => void;
		};
		// PlayerModule may be absent in some emulator/client environments.
		// Keep TouchGui handling independent from the default controls module.
		const playerModule = playerScripts.FindFirstChild("PlayerModule");
		const controls = playerModule?.IsA("ModuleScript")
			? (require(playerModule) as { GetControls: () => PlayerControls }).GetControls()
			: undefined;
		const areControlsEnabled = () =>
			controls
				? controls.IsEnabled
					? controls.IsEnabled()
					: controls.disabled !== undefined
						? !controls.disabled
						: controls.enabled !== false
				: undefined;

		let previousControlsEnabled: boolean | undefined;
		let touchGui: ScreenGui | undefined;
		let previousTouchGuiEnabled: boolean | undefined;

		const hideTouchGui = (candidate?: Instance) => {
			const child = candidate ?? playerGui.FindFirstChild("TouchGui");
			if (!child || !child.IsA("ScreenGui")) return;

			if (touchGui !== child) {
				touchGui = child;
				previousTouchGuiEnabled = child.Enabled;
			}
			child.Enabled = false;
		};

		const restoreTouchGui = () => {
			if (touchGui && previousTouchGuiEnabled !== undefined) {
				touchGui.Enabled = previousTouchGuiEnabled;
			}
			touchGui = undefined;
			previousTouchGuiEnabled = undefined;
		};

		const touchGuiAdded = playerGui.ChildAdded.Connect((child) => {
			if (open() && child.Name === "TouchGui") hideTouchGui(child);
		});

		effect(() => {
			if (open()) {
				if (controls) {
					if (previousControlsEnabled === undefined) previousControlsEnabled = areControlsEnabled();
					controls.Disable();
				}
				hideTouchGui();
			} else {
				if (controls && previousControlsEnabled !== undefined) {
					if (previousControlsEnabled) controls.Enable();
					else controls.Disable();
					previousControlsEnabled = undefined;
				}
				restoreTouchGui();
			}
		});

		cleanup(() => {
			touchGuiAdded.Disconnect();
			if (controls && previousControlsEnabled !== undefined) {
				if (previousControlsEnabled) controls.Enable();
				else controls.Disable();
			}
			restoreTouchGui();
		});
	}
	const selectedCategory = source<UpgradeCategoryId | undefined>(undefined);
	const selectedNodeId = source<string | undefined>(undefined);
	const draggedThisPress = source(false);
	const zoom = source(1);
	const panX = source(0);
	const panY = source(0);

	let canvasWidth = 0;
	let canvasHeight = 0;

	const getUiScale = () => {
		let ancestor: Instance | undefined = viewport;
		while (ancestor && !ancestor.IsA("ScreenGui")) ancestor = ancestor.Parent ?? undefined;
		const responsiveScale = ancestor?.FindFirstChild("ResponsiveUiScale");
		return responsiveScale?.IsA("UIScale") ? math.max(responsiveScale.Scale, 0.01) : 1;
	};

	// Canvas offsets and metrics are authored in design-space units.
	const getViewportSize = () => viewport.AbsoluteSize.div(getUiScale());

	const clampPan = (value: number, scale: number, contentSize: number, viewportSize: number) => {
		const overflow = math.max(0, contentSize * scale - viewportSize) / 2;
		// Keep extra room beyond the canvas so the player can pan farther past its edges.
		const margin = CANVAS_PADDING * scale + viewportSize * 0.5 + 48;
		const limit = overflow + margin;
		return math.clamp(value, -limit, limit);
	};

	const gemsSource = PlayerDataStore.getWhen(open, ["Gems"]);

	const viewport = create("Frame")({
		Name: "TreeViewport",
		Size: UDim2.fromScale(1, 1),
		Position: UDim2.fromScale(0, 0),
		BackgroundColor3: Color3.fromRGB(7, 10, 20),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ClipsDescendants: true,
		Active: true,
		ZIndex: 1,
	});

	const gemsCounter = create("Frame")({
		Name: "GemCounter",
		Size: UDim2.fromOffset(238, 84),
		Position: new UDim2(0.5, 0, 0, 18),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundTransparency: 1,
		ZIndex: 2,
		0: create("UIScale")({ Scale: 0.68 }),
		1: CounterDisplay({
			name: "GemCounterDisplay",
			caption: "GEMS",
			icon: Assets.gem,
			value: () => formatCompact((gemsSource() as number | undefined) ?? 0),
			scale: () => 1,
			width: 238,
			gradient: new ColorSequence(Color3.fromRGB(190, 250, 255), Color3.fromRGB(40, 170, 240)),
			strokeColor: Color3.fromRGB(0, 40, 75),
			autoWidth: true,
			anchorPoint: new Vector2(1, 0),
			position: UDim2.fromScale(1, 0),
			valueAlignment: Enum.TextXAlignment.Right,
			captionAlignment: Enum.TextXAlignment.Right,
		}),
	});

	const bottomClose = SimButton({
		name: "BackOrCloseUpgradeTree",
		text: "CLOSE",
		size: UDim2.fromOffset(190, 54),
		position: new UDim2(0.5, 0, 1, -18),
		anchorPoint: new Vector2(0.5, 1),
		textSize: 25,
		visible: () => true,
		color: Color3.fromRGB(255, 255, 255),
		gradient: Theme.gradients.red,
		strokeColor: Theme.colors.outline,
		onClick: () => {
			selectedCategory(undefined);
			selectedNodeId(undefined);
			OverlayController.HideAll();
			UiStore.close();
		},
	});

	raiseZIndex(bottomClose, 2);

	let disposeMap: (() => void) | undefined;
	let viewportSizeConnection: RBXScriptConnection | undefined;
	let mapGeneration = 0;
	let focusTweenX: Tween | undefined;
	let focusTweenY: Tween | undefined;
	let focusValueX: NumberValue | undefined;
	let focusValueY: NumberValue | undefined;
	let focusChangedX: RBXScriptConnection | undefined;
	let focusChangedY: RBXScriptConnection | undefined;

	const focusNode = (position: Vector2) => {
		focusTweenX?.Cancel();
		focusTweenY?.Cancel();
		focusChangedX?.Disconnect();
		focusChangedY?.Disconnect();
		focusValueX?.Destroy();
		focusValueY?.Destroy();

		const viewportSize = getViewportSize();
		const currentZoom = zoom();
		const nodeCenter = position.add(new Vector2(NODE_WIDTH / 2, NODE_HEIGHT / 2));
		// UIScale scales the canvas around its center, not its top-left corner.
		// Offset the node from the canvas center before applying zoom.
		const targetX = clampPan(
			viewportSize.X / 2 - (nodeCenter.X - canvasWidth / 2) * currentZoom,
			currentZoom,
			canvasWidth,
			viewportSize.X,
		);
		const targetY = clampPan(
			viewportSize.Y / 2 - (nodeCenter.Y - canvasHeight / 2) * currentZoom,
			currentZoom,
			canvasHeight,
			viewportSize.Y,
		);

		focusValueX = new Instance("NumberValue");
		focusValueY = new Instance("NumberValue");
		focusValueX.Value = panX();
		focusValueY.Value = panY();
		focusChangedX = focusValueX.GetPropertyChangedSignal("Value").Connect(() => panX(focusValueX!.Value));
		focusChangedY = focusValueY.GetPropertyChangedSignal("Value").Connect(() => panY(focusValueY!.Value));
		const info = new TweenInfo(0.5, Enum.EasingStyle.Quint, Enum.EasingDirection.Out);
		focusTweenX = TweenService.Create(focusValueX, info, { Value: targetX });
		focusTweenY = TweenService.Create(focusValueY, info, { Value: targetY });
		focusTweenX.Play();
		focusTweenY.Play();
	};

	effect(() => {
		const generation = ++mapGeneration;
		viewportSizeConnection?.Disconnect();
		viewportSizeConnection = undefined;
		const isOpen = open();
		const category = selectedCategory();
		OverlayController.HideAll();
		disposeMap?.();
		disposeMap = undefined;
		selectedNodeId(undefined);
		if (!isOpen) return;

		const [destroyMap, map] = root(() => {
			const built = buildMap(
				category ? CATEGORY_UPGRADE_TREES[category] : MAIN_UPGRADE_TREE,
				open,
				(id) => selectedNodeId(id),
				(id) => selectedCategory(id),
				() => !draggedThisPress(),
				() => {
					if (category) {
						selectedCategory(undefined);
						selectedNodeId(undefined);
						OverlayController.HideAll();
					} else {
						selectedCategory(undefined);
						selectedNodeId(undefined);
						OverlayController.HideAll();
						UiStore.close();
					}
				},
				zoom,
				focusNode,
				panX,
				panY,
			);
			cleanup(() => built.canvas.Destroy());
			return built;
		});

		map.canvas.Parent = viewport;
		disposeMap = destroyMap;

		canvasWidth = map.width;
		canvasHeight = map.height;

		// Use the actual layout signal instead of guessing readiness with task.delay(0.03).
		const updateInitialView = () => {
			if (!open() || generation !== mapGeneration) return;
			const viewportSize = getViewportSize();
			if (viewportSize.X <= 0 || viewportSize.Y <= 0) return;
			const width = viewportSize.X;
			const height = math.max(viewportSize.Y - HEADER_HEIGHT, 1);
			const availableWidth = math.max(width - 48, 320);
			const availableHeight = math.max(height - 160, 240);
			const initialZoom = math.clamp(
				math.min(availableWidth / map.width, availableHeight / map.height) * INITIAL_ZOOM_BOOST,
				MIN_ZOOM, MAX_ZOOM,
			);
			const centeredPanX = -(map.rootX - map.width / 2) * initialZoom;
			const centeredPanY = -(map.rootY - map.height / 2) * initialZoom;
			zoom(initialZoom);
			panX(clampPan(centeredPanX, initialZoom, canvasWidth, width));
			panY(clampPan(centeredPanY, initialZoom, canvasHeight, height));
		};
		viewportSizeConnection = viewport.GetPropertyChangedSignal("AbsoluteSize").Connect(updateInitialView);
		updateInitialView();
	});

	cleanup(() => {
		mapGeneration++;
		viewportSizeConnection?.Disconnect();
		viewportSizeConnection = undefined;
		focusTweenX?.Cancel();
		focusTweenY?.Cancel();
		focusChangedX?.Disconnect();
		focusChangedY?.Disconnect();
		focusValueX?.Destroy();
		focusValueY?.Destroy();
		focusTweenX = undefined;
		focusTweenY = undefined;
		focusChangedX = undefined;
		focusChangedY = undefined;
		focusValueX = undefined;
		focusValueY = undefined;
		disposeMap?.();
		disposeMap = undefined;
	});

	let pointerDown = false;
	let panning = false;
	let activeTouch: InputObject | undefined;
	const touchPositions = new Map<InputObject, Vector2>();
	let pinchStartDistance = 0;
	let pinchStartZoom = 1;
	let dragStart = Vector2.zero;
	let lastPointer = Vector2.zero;

	const isInsideViewport = (position: Vector2) => {
		const topLeft = viewport.AbsolutePosition;
		const size = viewport.AbsoluteSize;
		return (
			position.X >= topLeft.X &&
			position.X <= topLeft.X + size.X &&
			position.Y >= topLeft.Y &&
			position.Y <= topLeft.Y + size.Y
		);
	};

	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;

	// FeatureButton is a Frame containing a nested TextButton. Check the full
	// ancestor chain so the map gesture handler never steals a button tap.
	const isButtonTarget = (object: GuiObject): boolean => {
		let current: Instance | undefined = object;
		while (current && current !== viewport) {
			if (current.IsA("GuiButton")) return true;
			current = current.Parent ?? undefined;
		}
		return false;
	};

	const inputBegan = UserInputService.InputBegan.Connect((input) => {
		if (!open()) return;
		if (
			input.UserInputType !== Enum.UserInputType.MouseButton1 &&
			input.UserInputType !== Enum.UserInputType.Touch
		)
			return;

		const pointer =
			input.UserInputType === Enum.UserInputType.Touch
				? new Vector2(input.Position.X, input.Position.Y)
				: UserInputService.GetMouseLocation();

		if (!isInsideViewport(pointer)) return;

		// Reset this before the early return: otherwise a previous pan can leave
		// the next tap marked as a drag and silently reject the first purchase.
		draggedThisPress(false);
		const pressedObjects = playerGui.GetGuiObjectsAtPosition(pointer.X, pointer.Y);
		for (const object of pressedObjects) {
			if (object.IsDescendantOf(viewport) && isButtonTarget(object)) return;
		}

		if (input.UserInputType === Enum.UserInputType.Touch) {
			touchPositions.set(input, pointer);
			if (touchPositions.size() >= 2) {
				pointerDown = false;
				panning = false;
				activeTouch = undefined;
				draggedThisPress(true);
				pinchStartDistance = 0;
				pinchStartZoom = zoom();
				return;
			}
		}

		pointerDown = true;
		activeTouch = input.UserInputType === Enum.UserInputType.Touch ? input : undefined;
		panning = false;
		draggedThisPress(false);
		dragStart = pointer;
		lastPointer = pointer;
	});

	const inputChanged = UserInputService.InputChanged.Connect((input) => {
		if (!open()) return;

		if (input.UserInputType === Enum.UserInputType.MouseWheel) {
			const wheelDelta = input.Position.Z;
			if (wheelDelta === 0) return;

			const mouse = UserInputService.GetMouseLocation();
			if (!isInsideViewport(mouse)) return;

			const oldZoom = zoom();
			const currentPanX = panX();
			const currentPanY = panY();
			const newZoom = math.clamp(oldZoom * math.pow(1.18, wheelDelta), MIN_ZOOM, MAX_ZOOM);
			if (newZoom === oldZoom) return;

			const localMouse = mouse.sub(viewport.AbsolutePosition).div(getUiScale());
			const viewportSize = getViewportSize();
			const viewportCenter = viewportSize.div(2);
			const canvasX = (localMouse.X - viewportCenter.X - currentPanX) / oldZoom;
			const canvasY = (localMouse.Y - viewportCenter.Y - currentPanY) / oldZoom;

			zoom(newZoom);
			panX(clampPan(localMouse.X - viewportCenter.X - canvasX * newZoom, newZoom, canvasWidth, viewportSize.X));
			panY(clampPan(localMouse.Y - viewportCenter.Y - canvasY * newZoom, newZoom, canvasHeight, viewportSize.Y));
			return;
		}

		if (input.UserInputType === Enum.UserInputType.Touch && touchPositions.has(input)) {
			const pointer = new Vector2(input.Position.X, input.Position.Y);
			touchPositions.set(input, pointer);

			if (touchPositions.size() >= 2) {
				const points: Vector2[] = [];
				touchPositions.forEach((point) => points.push(point));
				const first = points[0];
				const second = points[1];
				const distance = second.sub(first).Magnitude;
				const midpoint = first.add(second).div(2);

				if (pinchStartDistance <= 0) {
					pinchStartDistance = math.max(distance, 1);
					pinchStartZoom = zoom();
				} else {
					const oldZoom = zoom();
					const currentPanX = panX();
					const currentPanY = panY();
					const newZoom = math.clamp(
						(pinchStartZoom * distance) / pinchStartDistance,
						MIN_ZOOM,
						MAX_ZOOM,
					);
					if (newZoom !== oldZoom) {
						const uiScale = getUiScale();
						const localMidpoint = midpoint.sub(viewport.AbsolutePosition).div(uiScale);
						const viewportSize = getViewportSize();
						const viewportCenter = viewportSize.div(2);
						const canvasX = (localMidpoint.X - viewportCenter.X - currentPanX) / oldZoom;
						const canvasY = (localMidpoint.Y - viewportCenter.Y - currentPanY) / oldZoom;

						panX(
							clampPan(
								localMidpoint.X - viewportCenter.X - canvasX * newZoom,
								newZoom,
								canvasWidth,
								viewportSize.X,
							),
						);
						panY(
							clampPan(
								localMidpoint.Y - viewportCenter.Y - canvasY * newZoom,
								newZoom,
								canvasHeight,
								viewportSize.Y,
							),
						);
						zoom(newZoom);
					}
				}
				return;
			}
		}

		const isMouseMove =
			input.UserInputType === Enum.UserInputType.MouseMovement &&
			pointerDown &&
			activeTouch === undefined;
		const isTouchMove =
			input.UserInputType === Enum.UserInputType.Touch && pointerDown && activeTouch === input;

		if (!isMouseMove && !isTouchMove) return;

		const pointer = isTouchMove
			? new Vector2(input.Position.X, input.Position.Y)
			: UserInputService.GetMouseLocation();

		const dragThreshold = isTouchMove ? 12 : 6;
		if (!panning && pointer.sub(dragStart).Magnitude >= dragThreshold) {
			panning = true;
			draggedThisPress(true);
			lastPointer = dragStart;
		}

		if (!panning) return;

		const delta = pointer.sub(lastPointer).div(getUiScale());
		lastPointer = pointer;
		const viewportSize = getViewportSize();

		panX(clampPan(panX() + delta.X, zoom(), canvasWidth, viewportSize.X));
		panY(clampPan(panY() + delta.Y, zoom(), canvasHeight, viewportSize.Y));
	});

	const inputEnded = UserInputService.InputEnded.Connect((input) => {
		if (input.UserInputType === Enum.UserInputType.Touch) {
			touchPositions.delete(input);
			if (touchPositions.size() < 2) pinchStartDistance = 0;
		}

		if (
			input.UserInputType === Enum.UserInputType.MouseButton1 ||
			(input.UserInputType === Enum.UserInputType.Touch && activeTouch === input)
		) {
			pointerDown = false;
			panning = false;
			activeTouch = undefined;
		}

		// Continue dragging with the remaining finger after a pinch ends.
		if (input.UserInputType === Enum.UserInputType.Touch && touchPositions.size() === 1) {
			touchPositions.forEach((position, touch) => {
				activeTouch = touch;
				dragStart = position;
				lastPointer = position;
			});
			pointerDown = true;
			panning = false;
			draggedThisPress(true);
		}
	});

	const focusReleased = UserInputService.WindowFocusReleased.Connect(() => {
		pointerDown = false;
		panning = false;
		activeTouch = undefined;
		touchPositions.clear();
		pinchStartDistance = 0;
	});

	cleanup(() => {
		inputBegan.Disconnect();
		inputChanged.Disconnect();
		inputEnded.Disconnect();
		focusReleased.Disconnect();
		pointerDown = false;
		panning = false;
		activeTouch = undefined;
		touchPositions.clear();
		pinchStartDistance = 0;
	});

	const background = create("Frame")({
		Name: "ConstellationBackground",
		Size: UDim2.fromScale(1, 1),
		BackgroundColor3: Color3.fromRGB(7, 10, 20),
		BorderSizePixel: 0,
		ZIndex: 0,
		0: create("ImageLabel")({
			Name: "StudTexture",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Image: STUD_TEXTURE,
			ImageTransparency: 0.94,
			ScaleType: Enum.ScaleType.Tile,
			TileSize: UDim2.fromOffset(110, 110),
		}),
	});

	return create("Frame")({
		Name: "UpgradesPanel",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		Visible: open,
		ZIndex: 20,
		0: background,
		1: viewport,
		2: bottomClose,
		3: gemsCounter,
	});
}