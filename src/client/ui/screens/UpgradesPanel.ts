import { cleanup, create, effect, root, source, spring } from "@rbxts/vide";
import { TweenService, UserInputService } from "@rbxts/services";
import { UpgradeController } from "client/controllers/UpgradeController";
import { OverlayController } from "client/controllers/OverlayController";
import { SimButton } from "client/ui/components/SimButton";
import { CounterDisplay } from "client/ui/components/CounterDisplay";
import { Price } from "client/ui/components/Price";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
import { getUpgrade, UpgradeDef } from "shared/config/Upgrades";
import {
	CATEGORY_UPGRADE_TREES,
	categoryUpgradeKey,
	getUpgradeCategory,
	getUpgradeNode,
	MAIN_UPGRADE_TREE,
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
const HEX_HEIGHT = 128;
const HEX_WIDTH = math.round(HEX_HEIGHT * (2 / math.sqrt(3))); // 176px
const HEX_GAP = 14;

const NODE_WIDTH = HEX_WIDTH + 20;
const NODE_HEIGHT = HEX_HEIGHT + 24;
const CANVAS_PADDING = 72;
const STUD_TEXTURE = "rbxassetid://112234904981076";
const HEADER_HEIGHT = 0;
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 1.25;
const PAN_MARGIN_RATIO = 0.45;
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

const AXIAL_DIRECTIONS = [
	new Vector2(0, -1), // Вверх
	new Vector2(1, -1), // Вправо-вверх
	new Vector2(1, 0), // Вправо-вниз
	new Vector2(0, 1), // Вниз
	new Vector2(-1, 1), // Влево-вниз
	new Vector2(-1, 0), // Влево-вверх
];

function axialToScreen(cell: Vector2): Vector2 {
	return new Vector2(HEX_STEP_X * cell.X, HEX_STEP_Y * (cell.Y + cell.X / 2));
}

function branchDirections(count: number): Vector2[] {
	if (count <= 0) return [];
	if (count === 1) return [AXIAL_DIRECTIONS[0]];
	if (count === 2) return [AXIAL_DIRECTIONS[0], AXIAL_DIRECTIONS[3]];

	// Чередуем направления через одно (0, 2, 4), чтобы ветки не слипались в кашу
	const slots =
		count === 3
			? [0, 2, 4]
			: count === 4
				? [0, 1, 3, 4]
				: count === 5
					? [0, 1, 2, 3, 4]
					: [0, 1, 2, 3, 4, 5];

	const result: Vector2[] = [];
	for (let index = 0; index < count; index++) {
		result.push(AXIAL_DIRECTIONS[slots[index] ?? index % 6]);
	}
	return result;
}

function calculateRadialPositions(nodes: readonly UpgradeTreeNode[]): {
	positions: Map<string, Vector2>;
	cells: Map<string, Vector2>;
	directions: Map<string, Vector2>;
} {
	const positions = new Map<string, Vector2>();
	const cells = new Map<string, Vector2>();
	const nodeDirections = new Map<string, Vector2>();
	const children = new Map<string, UpgradeTreeNode[]>();
	const roots: UpgradeTreeNode[] = [];

	for (const node of nodes) {
		if (node.Parent) {
			const entries = children.get(node.Parent) ?? [];
			entries.push(node);
			children.set(node.Parent, entries);
		} else {
			roots.push(node);
		}
	}

	const occupied = new Set<string>();
	const visited = new Set<string>();
	const cellKey = (cell: Vector2) => `${cell.X},${cell.Y}`;

	// Занимаем центральный хаб (0, 0)
	occupied.add("0,0");

	const assign = (node: UpgradeTreeNode, fallbackCell: Vector2, incoming: Vector2) => {
		if (visited.has(node.Id)) return;
		visited.add(node.Id);

		const cell = node.Coord ? new Vector2(node.Coord.q, node.Coord.r) : fallbackCell;

		occupied.add(cellKey(cell));
		cells.set(node.Id, cell);
		nodeDirections.set(node.Id, incoming);
		positions.set(node.Id, axialToScreen(cell));

		const descendants = children.get(node.Id) ?? [];
		const dirs = descendants.size() === 1 ? [incoming] : branchDirections(descendants.size());

		for (let index = 0; index < descendants.size(); index++) {
			const direction = dirs[index % dirs.size()];
			// Шаг всегда 1 — никаких пустых дыр внутри ветки!
			let nextCell = cell.add(direction);
			while (occupied.has(cellKey(nextCell))) {
				nextCell = nextCell.add(direction);
			}
			assign(descendants[index], nextCell, direction);
		}
	};

	const rootDirections = branchDirections(roots.size());
	for (let index = 0; index < roots.size(); index++) {
		const direction = rootDirections[index];
		// Корни веток примыкают вплотную к центральному хабу (шаг 1)
		let cell = direction;
		while (occupied.has(cellKey(cell))) {
			cell = cell.add(direction);
		}
		assign(roots[index], cell, direction);
	}

	return { positions, cells, directions: nodeDirections };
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

function getNodeState(node: UpgradeTreeNode, active: () => boolean) {
	const def: UpgradeDef | undefined =
		node.Type === "Upgrade" && node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	const categoryDef = node.Type === "Category" ? getUpgradeCategory(node.Id) : undefined;
	const nodeLevel = node.Level ?? 1;
	const tierTargets = def ? upgradeTierTargets(def.MaxLevel) : [];
	const targetLevel = def ? (tierTargets[nodeLevel - 1] ?? node.TargetLevel ?? nodeLevel) : 1;
	const previousTargetLevel = nodeLevel === 1 ? 0 : (tierTargets[nodeLevel - 2] ?? targetLevel - 1);
	const tierCount = def ? upgradeTierCount(def.MaxLevel) : 1;
	const dataKey = nodeDataKey(node);

	const ownLevel = PlayerDataStore.pickFrom<number>(
		["Upgrades", dataKey],
		(data) => (data.Upgrades as Record<string, number | undefined>)[dataKey] ?? 0,
	);

	const parentNode = node.Parent ? getUpgradeNode(node.Parent) : undefined;
	const parentKey = parentNode ? nodeDataKey(parentNode) : undefined;

	const parentLevel = parentKey
		? PlayerDataStore.pickFrom<number>(
				["Upgrades", parentKey],
				(data) => (data.Upgrades as Record<string, number | undefined>)[parentKey] ?? 0,
			)
		: undefined;

	const gems = PlayerDataStore.get<number>(["Gems"]);
	const upgrades = PlayerDataStore.get<UpgradeProgress>(["Upgrades"]);

	const level = () => ownLevel() ?? 0;

	const availableCount = () =>
		categoryDef
			? countAffordableUpgradeNodes(upgrades() ?? {}, gems() ?? 0, node.Id as UpgradeCategoryId)
			: 0;

	const parentPurchased = () => {
		if (!parentNode) return true;
		return (
			(parentLevel?.() ?? 0) >=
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

	const cost = () => (def ? upgradeTierCost(def, nodeLevel, previousTargetLevel) : 0);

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

function raiseZIndex(instance: Instance, value: number) {
	if (instance.IsA("GuiObject")) instance.ZIndex = value;
	for (const child of instance.GetDescendants()) {
		if (child.IsA("GuiObject")) child.ZIndex = value;
	}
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
	zIndex = 3,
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
			ZIndex: zIndex,
		});
	}

	return create("Frame")({
		Name: name,
		Size: UDim2.fromOffset(math.round(width), math.round(height)),
		Position: new UDim2(0.5, 0, 0.5, 0),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		Visible: visible ?? true,
		ZIndex: zIndex,
		...parts,
	});
}

function createHexagon(
	name: string,
	_width: number,
	height: number,
	gradient: ColorSequence | (() => ColorSequence),
	outline: Color3,
	_glow?: Color3,
	fillTransparency = 0,
	zIndex = 3,
) {
	const getFillColor = () => {
		const seq = typeIs(gradient, "function") ? gradient() : gradient;
		const first = seq.Keypoints[0].Value;
		const last = seq.Keypoints[seq.Keypoints.size() - 1].Value;
		return first.Lerp(last, 0.45);
	};

	const borderThickness = 10; // по 5px обводки с каждой стороны
	const width = math.round(height * (2 / math.sqrt(3)));

	return create("Frame")({
		Name: name,
		Size: UDim2.fromOffset(width, height),
		Position: new UDim2(0.5, 0, 0.5, 0),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		ZIndex: zIndex,
		0: createSolidHexLayer("Outline", height, outline, 0, undefined, zIndex),
		1: createSolidHexLayer("Fill", height - borderThickness, getFillColor, fillTransparency, undefined, zIndex + 1),
	});
}

function UpgradeNodeCard(
	node: UpgradeTreeNode,
	state: ReturnType<typeof getNodeState>,
	position: Vector2,
	appearDelay: number,
	selectNode: (id: string | undefined) => void,
	canSelect: () => boolean,
	selectedCategoryForNode: (id: UpgradeCategoryId) => void,
	getSelectedNode: () => string | undefined,
	onAppearComplete: () => void,
	zoom: () => number,
) {
	const appearTarget = source(0);
	const [appearScale] = spring(appearTarget, 0.18, 0.7);
	const revealTarget = source(18);
	const [revealY] = spring(revealTarget, 0.18, 0.68);
	const buttonAnimation = useButtonAnimation();
	const isHovered = source(false);

	let alive = true;
	let hasAppeared = false;
	let revealStarted = false;
	let revealCompleted = false;

	cleanup(() => {
		alive = false;
	});

	effect(() => {
		if (!state.visible() || hasAppeared) return;
		hasAppeared = true;
		task.delay(appearDelay, () => {
			if (!alive || !state.visible()) return;
			revealStarted = true;
			appearTarget(1);
			revealTarget(0);
		});
	});

	effect(() => {
		const scale = appearScale();
		const offsetY = revealY();
		if (!revealStarted || revealCompleted || scale < 0.995 || offsetY > 0.5) return;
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
		ComboPower: {
			icon: Assets.hearth,
			top: Color3.fromRGB(35, 190, 255),
			bottom: Color3.fromRGB(0, 112, 235),
			glow: Color3.fromRGB(120, 225, 255),
		},
		ComboKeeper: {
			icon: Assets.clock,
			top: Color3.fromRGB(35, 190, 255),
			bottom: Color3.fromRGB(0, 112, 235),
			glow: Color3.fromRGB(120, 225, 255),
		},
		ComboSpeed: {
			icon: Assets.clickButton,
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
	};

	const categoryPalette: Record<string, { icon: string; top: Color3; bottom: Color3; glow: Color3 }> = {
		Precision: {
			icon: Assets.crit,
			top: Color3.fromRGB(255, 190, 55),
			bottom: Color3.fromRGB(245, 112, 0),
			glow: Color3.fromRGB(255, 225, 125),
		},
		Combo: {
			icon: Assets.hearth,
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

	const selectButton = create("TextButton")({
		Name: "Select",
		Size: UDim2.fromOffset(HEX_WIDTH, HEX_HEIGHT),
		Position: new UDim2(0.5, 0, 0.5, 0),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		Text: "",
		AutoButtonColor: false,
		ZIndex: 10,
		Activated: () => {
			if (!canSelect()) return;
			const touchInput = UserInputService.GetLastInputType() === Enum.UserInputType.Touch;
			if (touchInput && getSelectedNode() !== node.Id) {
				selectNode(node.Id);
				return;
			}
			selectNode(touchInput ? node.Id : undefined);
			if (node.Type === "Category") {
				selectedCategoryForNode(node.Id as UpgradeCategoryId);
			} else if (node.UpgradeId && node.Level && state.canBuy()) {
				UpgradeController.buy(node.Id);
			}
		},
		MouseEnter: () => {
			isHovered(true);
			buttonAnimation.hover();
		},
		MouseLeave: () => {
			isHovered(false);
			buttonAnimation.idle();
		},
		MouseButton1Down: () => buttonAnimation.press(),
		MouseButton1Up: () => buttonAnimation.hover(),
	});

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

		overlay.SetDynamicHolder("Cost", () => (state.cost() === 0 ? "FREE" : formatCompact(state.cost())));

		overlay.SetDynamicHolder("Requirement", () =>
			!state.purchased() && !state.canBuy() ? state.status() : "",
		);
	});

	cleanup(() => upgradeOverlay.Destroy());

	const availabilityBadge = Badge({
		name: "AvailableBadge",
		position: new UDim2(0.5, HEX_WIDTH * 0.28, 0.5, -HEX_HEIGHT * 0.28),
		anchorPoint: new Vector2(0.5, 0.5),
		value: () => {
			if (appearScale() < 0.995) return false;
			return node.Type === "Category" ? state.availableCount() : state.canBuy();
		},
		textSize: 22,
		font: UI_FONT,
		zIndex: 15,
	});

	const textBoost = () => math.clamp(1 / math.sqrt(zoom()), 1, 1.45);

	const nodeFrame = create("Frame")({
		Name: node.Id,
		Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: () =>
			UDim2.fromOffset(position.X + NODE_WIDTH / 2, position.Y + revealY() + NODE_HEIGHT / 2),
		BackgroundTransparency: 1,
		Visible: state.visible,
		ZIndex: () => (isHovered() ? 20 : 2),
		0: create("UIScale")({ Scale: () => appearScale() * buttonAnimation.scale() }),
		1: createHexagon(
			"Hexagon",
			HEX_WIDTH,
			HEX_HEIGHT,
			() => new ColorSequence(hexTop(), hexBottom()),
			node.Type === "Category" ? Color3.fromRGB(255, 225, 125) : Color3.fromRGB(145, 235, 255),
		),
		2: create("ImageLabel")({
			Name: "UpgradeIcon",
			Size: UDim2.fromOffset(54, 54),
			Position: new UDim2(0.5, 0, 0.5, -22),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: nodeIcon,
			ScaleType: Enum.ScaleType.Fit,
			ImageColor3: Color3.fromRGB(250, 250, 255),
			ZIndex: 6,
		}),
		3: create("TextLabel")({
			Name: "UpgradeName",
			Size: () => UDim2.fromOffset(130 * textBoost(), 30 * textBoost()),
			Position: new UDim2(0.5, 0, 0.5, 18),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Text: nodeTitle(node),
			TextColor3: () => (state.parentPurchased() ? Color3.fromRGB(255, 255, 255) : Color3.fromRGB(165, 170, 185)),
			TextSize: () => math.round(12 * textBoost()),
			FontFace: UI_FONT,
			TextWrapped: true,
			TextXAlignment: Enum.TextXAlignment.Center,
			TextYAlignment: Enum.TextYAlignment.Center,
			ZIndex: 11,
			0: create("UIStroke")({ Color: () => colors.bottom.Lerp(Color3.fromRGB(0, 0, 0), 0.48), Thickness: 1.5 }),
		}),
		4:
			node.Type === "Category"
				? create("TextLabel")({
						Name: "CategoryProgress",
						Size: UDim2.fromOffset(120, 28),
						Position: new UDim2(0.5, 0, 0.5, 40),
						AnchorPoint: new Vector2(0.5, 0.5),
						BackgroundTransparency: 1,
						Text: state.categoryProgress,
						TextColor3: Color3.fromRGB(245, 245, 255),
						TextSize: 17,
						FontFace: UI_FONT,
						TextXAlignment: Enum.TextXAlignment.Center,
						TextYAlignment: Enum.TextYAlignment.Center,
						ZIndex: 12,
						0: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 1.5 }),
					})
				: Price({
						name: "UpgradePrice",
						zIndex: 12,
						position: new UDim2(0.5, 0, 0.5, 48),
						icon: Assets.gem,
						value: () => (state.cost() === 0 ? 0 : formatCompact(state.cost())),
						height: 28,
						iconSize: 20,
						textSize: 16,
						color: () => (state.gems() ?? 0) >= state.cost() ? Color3.fromRGB(255, 255, 255) : Color3.fromRGB(255, 155, 155),
						strokeColor: colors.bottom.Lerp(Color3.fromRGB(0, 0, 0), 0.48),
						visible: () => !state.purchased(),
					}),
		5: createSolidHexLayer(
			"LockedShade",
			HEX_HEIGHT - 10,
			Color3.fromRGB(8, 10, 18),
			0.45,
			() => !state.parentPurchased(),
			7,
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
			ZIndex: 9,
		}),
		7: selectButton,
		8: availabilityBadge,
	});

	let wasPurchased = state.purchased();

	effect(() => {
		const purchased = state.purchased();
		if (purchased && !wasPurchased) {
			appearTarget(1.18);
			task.delay(0.2, () => {
				if (alive) appearTarget(1);
			});

			for (let i = 0; i < 14; i++) {
				const particle = new Instance("Frame");
				const size = 7 + (i % 3) * 3;
				const angle = (i / 14) * math.pi * 2;
				const distance = 58 + (i % 4) * 15;

				particle.Name = "UpgradeBurst";
				particle.Size = UDim2.fromOffset(size, size);
				particle.AnchorPoint = new Vector2(0.5, 0.5);
				particle.Position = UDim2.fromOffset(NODE_WIDTH / 2, NODE_HEIGHT / 2);
				particle.BackgroundColor3 = i % 3 === 0 ? Color3.fromRGB(255, 255, 255) : colors.top;
				particle.BorderSizePixel = 0;
				particle.Rotation = i * 19;
				particle.ZIndex = 20;
				particle.Parent = nodeFrame;

				const stroke = new Instance("UIStroke");
				stroke.Thickness = 2;
				stroke.Parent = particle;

				TweenService.Create(
					particle,
					new TweenInfo(0.6, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
					{
						Position: UDim2.fromOffset(
							NODE_WIDTH / 2 + math.cos(angle) * distance,
							NODE_HEIGHT / 2 + math.sin(angle) * distance,
						),
						Rotation: particle.Rotation + 150,
						BackgroundTransparency: 1,
						Size: UDim2.fromOffset(size * 0.3, size * 0.3),
					},
				).Play();

				TweenService.Create(stroke, new TweenInfo(0.6), { Transparency: 1 }).Play();
				task.delay(0.65, () => particle.Destroy());
			}

			const floatingText = new Instance("TextLabel");
			floatingText.Name = "UpgradeFloatText";
			floatingText.BackgroundTransparency = 1;
			floatingText.Size = UDim2.fromOffset(150, 34);
			floatingText.AnchorPoint = new Vector2(0.5, 0.5);
			floatingText.Position = UDim2.fromOffset(NODE_WIDTH / 2, NODE_HEIGHT / 2 - 8);
			floatingText.FontFace = UI_FONT;
			floatingText.Text =
				node.Type === "Category" ? "UNLOCKED!" : "-" + formatGrouped(state.cost());
			floatingText.TextColor3 =
				node.Type === "Category" ? Color3.fromRGB(255, 226, 90) : Color3.fromRGB(255, 110, 110);
			floatingText.TextSize = 20;
			floatingText.TextStrokeColor3 = Color3.fromRGB(0, 0, 0);
			floatingText.TextStrokeTransparency = 0;
			floatingText.ZIndex = 21;
			floatingText.Parent = nodeFrame;

			TweenService.Create(
				floatingText,
				new TweenInfo(0.9, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
				{
					Position: UDim2.fromOffset(NODE_WIDTH / 2, 8),
					TextTransparency: 1,
					TextStrokeTransparency: 1,
				},
			).Play();

			task.delay(0.95, () => floatingText.Destroy());
		}
		wasPurchased = purchased;
	});

	return nodeFrame;
}

function MysteryNodeCard(position: Vector2, visible: () => boolean, appearDelay = 0) {
	const appearTarget = source(0);
	const [appearScale] = spring(appearTarget, 0.18, 0.7);
	const revealTarget = source(18);
	const [revealY] = spring(revealTarget, 0.18, 0.68);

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
			appearTarget(0);
			revealTarget(18);
			return;
		}
		if (wasVisible) return;
		wasVisible = true;
		const generation = ++revealGeneration;
		task.delay(appearDelay, () => {
			if (!alive || !visible() || generation !== revealGeneration) return;
			appearTarget(1);
			revealTarget(0);
		});
	});

	return create("Frame")({
		Name: "MysteryUpgrade",
		Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: () =>
			UDim2.fromOffset(position.X + NODE_WIDTH / 2, position.Y + revealY() + NODE_HEIGHT / 2),
		BackgroundTransparency: 1,
		Visible: visible,
		ZIndex: 2,
		0: create("UIScale")({ Scale: appearScale }),
		1: createHexagon(
			"MysteryHexagon",
			HEX_WIDTH,
			HEX_HEIGHT,
			new ColorSequence(Color3.fromRGB(36, 40, 54), Color3.fromRGB(22, 25, 36)),
			Color3.fromRGB(85, 90, 110),
			undefined,
			0,
			2,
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
			ZIndex: 4,
			0: create("UIStroke")({ Color: Color3.fromRGB(0, 0, 0), Thickness: 2 }),
		}),
	});
}

function buildMap(
	nodes: readonly UpgradeTreeNode[],
	active: () => boolean,
	selectNode: (id: string | undefined) => void,
	selectedCategoryForNode: (id: UpgradeCategoryId) => void,
	getSelectedNode: () => string | undefined,
	canSelect: () => boolean,
	onHubActivated: () => void,
	zoom: () => number,
	panX: () => number,
	panY: () => number,
) {
	const { positions, cells, directions } = calculateRadialPositions(nodes);
	const isMainMap = nodes === MAIN_UPGRADE_TREE;
	const hasHub = true;

	// Explicit ??? slots keep branch endings aligned with the authored axial map.
	const explicitMysteryCoords: Record<string, Vector2> = isMainMap
		? {
				ClickPower_III: new Vector2(-1, -3),
				GemBoost_II: new Vector2(3, 0),
				RebirthSlots_II: new Vector2(-3, 3),
			}
		: nodes === CATEGORY_UPGRADE_TREES.Precision
			? {
					CritChance_II: new Vector2(0, 1),
					CritPower_II: new Vector2(1, 0),
				}
			: nodes === CATEGORY_UPGRADE_TREES.Combo
				? { ComboKeeper_II: new Vector2(0, 1) }
				: nodes === CATEGORY_UPGRADE_TREES.Fortune
					? {
							GemFinder_III: new Vector2(-1, 1),
							GemFinder_III_2: new Vector2(0, 1),
							GemFinder_III_3: new Vector2(1, 0),
						}
					: {};

	const terminalUpgradeNodes = nodes.filter(
		(node) => node.Type === "Upgrade" && !nodes.some((candidate) => candidate.Parent === node.Id),
	);

	const occupiedCells = new Set<string>();
	cells.forEach((cell) => occupiedCells.add(\`\${cell.X},\${cell.Y}\`));
	occupiedCells.add("0,0");

	for (const node of terminalUpgradeNodes) {
		const baseCell = cells.get(node.Id) ?? Vector2.zero;
		const dir = directions.get(node.Id) ?? AXIAL_DIRECTIONS[0];
		let mysteryCell = explicitMysteryCoords[node.Id];
		if (!mysteryCell) {
			mysteryCell = baseCell.add(dir);
			while (occupiedCells.has(\`\${mysteryCell.X},\${mysteryCell.Y}\`)) {
				mysteryCell = mysteryCell.add(dir);
			}
		}
		occupiedCells.add(\`\${mysteryCell.X},\${mysteryCell.Y}\`);
		positions.set("Mystery_" + node.Id, axialToScreen(mysteryCell));
	}

	const metrics = measureRadialTree(positions, hasHub);
	const children: Record<number, Instance> = {
		0: create("UIScale")({ Scale: zoom }),
	};

	const nodeStates = new Map<string, ReturnType<typeof getNodeState>>();
	for (const node of nodes) {
		nodeStates.set(node.Id, getNodeState(node, active));
	}

	const mysteryVisible = new Map<string, () => boolean>();
	const revealMystery = new Map<string, () => void>();

	for (const node of terminalUpgradeNodes) {
		const shown = source(false);
		const terminalState = nodeStates.get(node.Id);
		effect(() => {
			if (terminalState?.purchased()) shown(true);
		});
		mysteryVisible.set(node.Id, () => shown());
		revealMystery.set(node.Id, () => shown(true));
	}

	const rootPosition = Vector2.zero;
	const visibleInRevealOrder = nodes.filter((node) => nodeStates.get(node.Id)?.visible() ?? false);

	visibleInRevealOrder.sort((a, b) => {
		const aDelta = (positions.get(a.Id) ?? Vector2.zero).sub(rootPosition);
		const bDelta = (positions.get(b.Id) ?? Vector2.zero).sub(rootPosition);
		if (math.abs(aDelta.Magnitude - bDelta.Magnitude) > 0.001) {
			return aDelta.Magnitude < bDelta.Magnitude;
		}
		const aAngle = (math.atan2(aDelta.Y, aDelta.X) + math.pi * 2) % (math.pi * 2);
		const bAngle = (math.atan2(bDelta.Y, bDelta.X) + math.pi * 2) % (math.pi * 2);
		return aAngle < bAngle;
	});

	const revealDelays = new Map<string, number>();
	visibleInRevealOrder.forEach((node, index) =>
		revealDelays.set(
			node.Id,
			visibleInRevealOrder.size() <= 1 ? 0 : (index / (visibleInRevealOrder.size() - 1)) * 0.5,
		),
	);

	let nodeIndex = 100;

	if (hasHub) {
		const hubCenterX = CANVAS_PADDING - metrics.minX;
		const hubCenterY = CANVAS_PADDING - metrics.minY;
		const hubButtonAnimation = useButtonAnimation(1.06, 0.9);
		
		children[nodeIndex++] = create("Frame")({
			Name: "Hub",
			Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
			AnchorPoint: new Vector2(0.5, 0.5),
			Position: UDim2.fromOffset(hubCenterX, hubCenterY),
			BackgroundTransparency: 1,
			ZIndex: 5,

			0: create("UIScale")({ Scale: hubButtonAnimation.scale }),
			1: createHexagon(
				"HubHexagon",
				HEX_WIDTH,
				HEX_HEIGHT,
				new ColorSequence(Color3.fromRGB(245, 55, 75), Color3.fromRGB(210, 15, 45)),
				Color3.fromRGB(255, 255, 255),
				undefined,
				0,
				6,
			),
			2: create("TextButton")({
				Name: "HubAction",
				Size: UDim2.fromOffset(HEX_WIDTH, HEX_HEIGHT),
				Position: new UDim2(0.5, 0, 0.5, 0),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Text: isMainMap ? "X" : "Back",
				TextColor3: Color3.fromRGB(255, 255, 255),
				TextSize: isMainMap ? 56 : 30,
				FontFace: UI_FONT,
				TextStrokeColor3: Color3.fromRGB(0, 0, 0),
				TextStrokeTransparency: 0,
				AutoButtonColor: false,
				ZIndex: 12,
				Activated: onHubActivated,
				MouseEnter: () => hubButtonAnimation.hover(),
				MouseLeave: () => hubButtonAnimation.idle(),
				MouseButton1Down: () => hubButtonAnimation.press(),
				MouseButton1Up: () => hubButtonAnimation.hover(),
			}),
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
			selectNode,
			canSelect,
			selectedCategoryForNode,
			getSelectedNode,
			() => revealMystery.get(node.Id)?.(),
			zoom,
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

	for (const node of terminalUpgradeNodes) {
		const center = positions.get("Mystery_" + node.Id) ?? Vector2.zero;
		const x = CANVAS_PADDING + center.X - metrics.minX - NODE_WIDTH / 2;
		const y = CANVAS_PADDING + center.Y - metrics.minY - NODE_HEIGHT / 2;

		children[nodeIndex++] = MysteryNodeCard(
			new Vector2(x, y),
			mysteryVisible.get(node.Id) ?? (() => false),
			(revealDelays.get(node.Id) ?? 0) + 0.12,
		);
	}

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
	const selectedCategory = source<UpgradeCategoryId | undefined>(undefined);
	const selectedNodeId = source<string | undefined>(undefined);
	const draggedThisPress = source(false);
	const zoom = source(1);
	const panX = source(0);
	const panY = source(0);

	const [smoothZoom] = spring(zoom, 0.18, 0.7);
	const [smoothPanX] = spring(panX, 0.18, 0.7);
	const [smoothPanY] = spring(panY, 0.18, 0.7);

	let canvasWidth = 0;
	let canvasHeight = 0;

	const clampPan = (value: number, scale: number, contentSize: number, viewportSize: number) => {
		const overflow = math.max(0, contentSize * scale - viewportSize) / 2;
		const limit = overflow + viewportSize * PAN_MARGIN_RATIO;
		return math.clamp(value, -limit, limit);
	};

	const gemsSource = PlayerDataStore.getWhen(open, ["Gems"]);

	const viewportChildren: Record<number, Instance> = {};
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
		...viewportChildren,
	});

	const gemsCounter = create("Frame")({
		Name: "GemCounter",
		Size: UDim2.fromOffset(238, 84),
		Position: new UDim2(0.5, 0, 0, 18),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundTransparency: 1,
		ZIndex: 30,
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

	raiseZIndex(bottomClose, 30);

	let disposeMap: (() => void) | undefined;

	effect(() => {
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
				() => selectedNodeId(),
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
				smoothZoom,
				smoothPanX,
				smoothPanY,
			);
			cleanup(() => built.canvas.Destroy());
			return built;
		});

		map.canvas.Parent = viewport;
		disposeMap = destroyMap;

		const viewportSize = viewport.AbsoluteSize;
		const fallbackSize = new Vector2(1280, 720);
		const width = viewportSize.X > 0 ? viewportSize.X : fallbackSize.X;
		const height = viewportSize.Y > 0 ? viewportSize.Y : fallbackSize.Y - HEADER_HEIGHT;

		canvasWidth = map.width;
		canvasHeight = map.height;

		const initialZoom = 1;
		const centeredPanX = -(map.rootX - map.width / 2) * initialZoom;
		const centeredPanY = -(map.rootY - map.height / 2) * initialZoom;

		zoom(initialZoom * 0.55);
		panX(centeredPanX);
		panY(centeredPanY);

		task.delay(0.03, () => {
			if (!open()) return;
			zoom(initialZoom);
			panX(clampPan(centeredPanX, initialZoom, canvasWidth, width));
			panY(clampPan(centeredPanY, initialZoom, canvasHeight, height));
		});
	});

	cleanup(() => {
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
			const mouse = UserInputService.GetMouseLocation();
			if (!isInsideViewport(mouse)) return;

			const oldZoom = zoom();
			const newZoom = math.clamp(oldZoom * (1 + input.Position.Z * 0.12), MIN_ZOOM, MAX_ZOOM);
			if (newZoom === oldZoom) return;

			const viewportPosition = viewport.AbsolutePosition;
			const localMouse = mouse.sub(viewportPosition);
			const viewportCenter = viewport.AbsoluteSize.div(2);
			const canvasX = (localMouse.X - viewportCenter.X - panX()) / oldZoom;
			const canvasY = (localMouse.Y - viewportCenter.Y - panY()) / oldZoom;

			zoom(newZoom);
			panX(
				clampPan(
					localMouse.X - viewportCenter.X - canvasX * newZoom,
					newZoom,
					canvasWidth,
					viewport.AbsoluteSize.X,
				),
			);
			panY(
				clampPan(
					localMouse.Y - viewportCenter.Y - canvasY * newZoom,
					newZoom,
					canvasHeight,
					viewport.AbsoluteSize.Y,
				),
			);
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
					const newZoom = math.clamp(
						(pinchStartZoom * distance) / pinchStartDistance,
						MIN_ZOOM,
						MAX_ZOOM,
					);
					if (newZoom !== oldZoom) {
						const localMidpoint = midpoint.sub(viewport.AbsolutePosition);
						const viewportCenter = viewport.AbsoluteSize.div(2);
						const canvasX = (localMidpoint.X - viewportCenter.X - panX()) / oldZoom;
						const canvasY = (localMidpoint.Y - viewportCenter.Y - panY()) / oldZoom;

						panX(
							clampPan(
								localMidpoint.X - viewportCenter.X - canvasX * newZoom,
								newZoom,
								canvasWidth,
								viewport.AbsoluteSize.X,
							),
						);
						panY(
							clampPan(
								localMidpoint.Y - viewportCenter.Y - canvasY * newZoom,
								newZoom,
								canvasHeight,
								viewport.AbsoluteSize.Y,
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

		if (!panning && pointer.sub(dragStart).Magnitude >= 6) {
			panning = true;
			draggedThisPress(true);
			lastPointer = dragStart;
		}

		if (!panning) return;

		const delta = pointer.sub(lastPointer);
		lastPointer = pointer;

		panX(clampPan(panX() + delta.X, zoom(), canvasWidth, viewport.AbsoluteSize.X));
		panY(clampPan(panY() + delta.Y, zoom(), canvasHeight, viewport.AbsoluteSize.Y));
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
			ZIndex: 0,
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