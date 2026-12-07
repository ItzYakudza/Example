import { cleanup, create, effect, root, source, spring } from "@rbxts/vide";
import { RunService, UserInputService } from "@rbxts/services";
import { UpgradeController } from "client/controllers/UpgradeController";
import { SimButton } from "client/ui/components/SimButton";
import { CounterDisplay } from "client/ui/components/CounterDisplay";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { Assets } from "client/ui/theme/Assets";
import { getUpgrade, UpgradeDef, upgradeCost } from "shared/config/Upgrades";
import {
	CATEGORY_UPGRADE_TREES,
	categoryUpgradeKey,
	getUpgradeCategory,
	getUpgradeNode,
	MAIN_UPGRADE_TREE,
	toRomanNumeral,
	UpgradeCategoryId,
	UpgradeTreeNode,
} from "shared/config/UpgradeTree";
import { formatCompact, formatGrouped } from "shared/utils/FormatNumber";

const NODE_WIDTH = 156;
const NODE_HEIGHT = 210;
const CANVAS_PADDING = 260;
const HEX_FILL = "rbxassetid://100236140403901";
const HEX_FRAME = "rbxassetid://117026475691862";
const HEX_GLOW = "rbxassetid://102527559853138";
const STUD_TEXTURE = "rbxassetid://112234904981076";
const HEADER_HEIGHT = 0;
const MIN_ZOOM = 0.12;
const MAX_ZOOM = 2.4;

interface CanvasMetrics {
	width: number;
	height: number;
	minX: number;
	minY: number;
}

const HEX_STEP_X = 114;
const HEX_STEP_Y = 132;

function calculateRadialPositions(nodes: readonly UpgradeTreeNode[]): Map<string, Vector2> {
	const children = new Map<string, UpgradeTreeNode[]>();
	const roots: UpgradeTreeNode[] = [];
	for (const node of nodes) {
		if (!node.Parent) roots.push(node);
		else {
			const list = children.get(node.Parent) ?? [];
			list.push(node);
			children.set(node.Parent, list);
		}
	}

	const positions = new Map<string, Vector2>();
	const occupied = new Set<string>();
	const directions = [
		new Vector2(1, 0), new Vector2(0.5, 1), new Vector2(-0.5, 1),
		new Vector2(-1, 0), new Vector2(-0.5, -1), new Vector2(0.5, -1),
	];
	const keyOf = (q: number, r: number) => `${q}:${r}`;
	const place = (node: UpgradeTreeNode, q: number, r: number, direction: number) => {
		let candidateQ = q;
		let candidateR = r;
		let candidateKey = keyOf(candidateQ, candidateR);
		if (occupied.has(candidateKey)) {
			for (let offset = 1; offset <= 6; offset++) {
				const candidateDirection = (direction + offset) % 6;
				const candidate = directions[candidateDirection];
				candidateQ = q + candidate.X;
				candidateR = r + candidate.Y;
				candidateKey = keyOf(candidateQ, candidateR);
				if (!occupied.has(candidateKey)) break;
			}
		}
		occupied.add(candidateKey);
		positions.set(node.Id, new Vector2(candidateQ * HEX_STEP_X, candidateR * HEX_STEP_Y));
		const descendants = children.get(node.Id) ?? [];
		for (let index = 0; index < descendants.size(); index++) {
			let nextDirection = direction;
			if (descendants.size() > 1) {
				const spread = [ -2, -1, 1, 2, 0, 3 ];
				nextDirection = (direction + spread[index % spread.size()] + 6) % 6;
			}
			const vector = directions[nextDirection];
			place(descendants[index], candidateQ + vector.X, candidateR + vector.Y, nextDirection);
		}
	};

	if (roots.size() === 1) place(roots[0], 0, 0, 0);
	else {
		for (let index = 0; index < roots.size(); index++) {
			const direction = math.floor(index * 6 / roots.size());
			const vector = directions[direction];
			place(roots[index], vector.X * 2, vector.Y * 2, direction);
		}
	}
	return positions;
}

function measureRadialTree(positions: Map<string, Vector2>): CanvasMetrics {
	let minX = 0;
	let minY = 0;
	let maxX = 0;
	let maxY = 0;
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
	return node.Type === "Category" ? categoryUpgradeKey(node.Id as UpgradeCategoryId) : node.UpgradeId!;
}

function nodeTitle(node: UpgradeTreeNode): string {
	if (node.Type === "Category") return getUpgradeCategory(node.Id)?.Name ?? node.Id;
	const def = node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	if (!def) return node.Id;
	const nodeLevel = node.Level ?? 1;
	return `${def.Name} ${toRomanNumeral(nodeLevel)}`;
}

function nodeDescription(node: UpgradeTreeNode): string {
 if (node.Type === "Category") return getUpgradeCategory(node.Id)?.Description ?? "Unlock a new upgrade path";
 const def = node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
 const level = node.Level ?? 1;
 return def ? `${def.Describe(level - 1)}  →  ${def.Describe(level)}` : "";
}

function getNodeState(node: UpgradeTreeNode, active: () => boolean) {
	const def: UpgradeDef | undefined = node.Type === "Upgrade" && node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	const categoryDef = node.Type === "Category" ? getUpgradeCategory(node.Id) : undefined;
	const nodeLevel = node.Level ?? 1;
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
	const rebirths = PlayerDataStore.get<number>(["Rebirths"]);

	const level = () => ownLevel() ?? 0;
	const parentPurchased = () =>
		!parentNode ||
		(parentLevel?.() ?? 0) >= (parentNode.Type === "Category" ? 1 : (parentNode.Level ?? 1));
	const purchased = () => (categoryDef ? level() > 0 : nodeLevel <= level());
	const visible = () => purchased() || parentPurchased();
	const lockedByRebirth = () => def !== undefined && (rebirths() ?? 0) < def.RequiredRebirths;
	const cost = () => (def ? upgradeCost(def, nodeLevel - 1) : (categoryDef?.BaseCost ?? 0));
	const canBuy = () => {
		if (!visible() || !parentPurchased() || (gems() ?? 0) < cost()) return false;
		if (categoryDef) return !purchased();
		return def !== undefined && !purchased() && level() === nodeLevel - 1 && !lockedByRebirth();
	};
	const actionText = () => {
		if (categoryDef) return purchased() ? "OPEN MAP" : "UNLOCK PATH";
		if (purchased()) return "OWNED";
		if (lockedByRebirth()) return "LOCKED";
		if (!parentPurchased()) return "LOCKED";
		return "PURCHASE";
	};
	const status = () => {
		if (purchased()) return categoryDef ? "PATH UNLOCKED" : "OWNED";
		if (!parentPurchased()) return "PREREQUISITE REQUIRED";
		if (lockedByRebirth()) return "REQUIRES " + formatGrouped(def!.RequiredRebirths) + " REBIRTHS";
		if ((gems() ?? 0) < cost()) return "NEED " + formatGrouped(cost() - (gems() ?? 0)) + " MORE GEMS";
		return categoryDef ? "READY TO UNLOCK" : "READY TO PURCHASE";
	};
	const nodeStatus = () => {
		if (purchased()) return "OWNED";
		if (!parentPurchased()) return "LOCKED";
		if (lockedByRebirth()) return "REBIRTH LOCK";
		return (gems() ?? 0) < cost() ? "NEED GEMS" : "READY";
	};
	const statusColor = () => {
		if (purchased()) return Color3.fromRGB(165, 175, 185);
		if (canBuy()) return Color3.fromRGB(105, 235, 145);
		if (lockedByRebirth() || !parentPurchased()) return Color3.fromRGB(230, 125, 125);
		return Color3.fromRGB(255, 205, 105);
	};
	const subtitle = () => {
		if (categoryDef) return categoryDef.Description;
		if (!def) return "";
		if (lockedByRebirth()) return "Requires " + formatGrouped(def.RequiredRebirths) + " rebirths";
		return purchased() ? def.Describe(nodeLevel) : def.Describe(nodeLevel - 1) + "  →  " + def.Describe(nodeLevel);
	};

	return {
		def,
		categoryDef,
		nodeLevel,
		level,
		parentPurchased,
		purchased,
		visible,
		lockedByRebirth,
		cost,
		canBuy,
		actionText,
		status,
		nodeStatus,
		statusColor,
		subtitle,
		gems,
	};
}

function raiseZIndex(instance: Instance, value: number) {
	if (instance.IsA("GuiObject")) instance.ZIndex = value;
	for (const child of instance.GetDescendants()) {
		if (child.IsA("GuiObject")) child.ZIndex = value;
	}
}

function UpgradeNodeCard(
 node: UpgradeTreeNode,
 state: ReturnType<typeof getNodeState>,
 position: Vector2,
 index: number,
 selectNode: (id: string | undefined) => void,
 setHoveredNode: (id: string | undefined) => void,
 canSelect: () => boolean,
 selectedCategoryForNode: (id: UpgradeCategoryId) => void,
) {
 const appearTarget = source(0);
 const [appearScale] = spring(appearTarget, 0.18, 0.7);
 const revealTarget = source(18);
 const [revealY] = spring(revealTarget, 0.18, 0.68);
 const buttonTarget = source(1);
 const [buttonScale] = spring(buttonTarget, 0.18, 0.72);
 let alive = true;
 let hasAppeared = false;
 cleanup(() => { alive = false; });
 effect(() => {
  if (!state.visible() || hasAppeared) return;
  hasAppeared = true;
  task.delay(math.min(index, 12) * 0.045, () => {
   if (!alive || !state.visible()) return;
   appearTarget(1);
   revealTarget(0);
  });
 });

 const palette: Record<string, { icon: string; top: Color3; bottom: Color3; glow: Color3 }> = {
  ClickPower: { icon: Assets.clickButton, top: Color3.fromRGB(255, 226, 90), bottom: Color3.fromRGB(255, 150, 20), glow: Color3.fromRGB(255, 235, 130) },
  AutoClicker: { icon: Assets.clock, top: Color3.fromRGB(104, 218, 255), bottom: Color3.fromRGB(15, 64, 173), glow: Color3.fromRGB(120, 220, 255) },
  GemBoost: { icon: Assets.gem, top: Color3.fromRGB(120, 255, 120), bottom: Color3.fromRGB(20, 170, 60), glow: Color3.fromRGB(120, 255, 150) },
  RebirthSlots: { icon: Assets.rebirth, top: Color3.fromRGB(210, 140, 255), bottom: Color3.fromRGB(110, 30, 200), glow: Color3.fromRGB(215, 150, 255) },
  CritChance: { icon: Assets.crit, top: Color3.fromRGB(255, 110, 110), bottom: Color3.fromRGB(200, 20, 30), glow: Color3.fromRGB(255, 130, 130) },
  CritPower: { icon: Assets.dice, top: Color3.fromRGB(255, 110, 110), bottom: Color3.fromRGB(160, 20, 55), glow: Color3.fromRGB(255, 130, 150) },
  ComboPower: { icon: Assets.hearth, top: Color3.fromRGB(210, 140, 255), bottom: Color3.fromRGB(110, 30, 200), glow: Color3.fromRGB(220, 160, 255) },
  ComboKeeper: { icon: Assets.clock, top: Color3.fromRGB(210, 140, 255), bottom: Color3.fromRGB(110, 30, 200), glow: Color3.fromRGB(220, 160, 255) },
  ComboSpeed: { icon: Assets.clickButton, top: Color3.fromRGB(210, 140, 255), bottom: Color3.fromRGB(110, 30, 200), glow: Color3.fromRGB(220, 160, 255) },
  GemFinder: { icon: Assets.gem, top: Color3.fromRGB(120, 255, 120), bottom: Color3.fromRGB(20, 170, 60), glow: Color3.fromRGB(120, 255, 150) },
 };
 const categoryPalette: Record<string, { icon: string; top: Color3; bottom: Color3; glow: Color3 }> = {
  Precision: { icon: Assets.crit, top: Color3.fromRGB(255, 110, 110), bottom: Color3.fromRGB(200, 20, 30), glow: Color3.fromRGB(255, 130, 130) },
  Combo: { icon: Assets.hearth, top: Color3.fromRGB(210, 140, 255), bottom: Color3.fromRGB(110, 30, 200), glow: Color3.fromRGB(220, 160, 255) },
  Fortune: { icon: Assets.gem, top: Color3.fromRGB(120, 255, 120), bottom: Color3.fromRGB(20, 170, 60), glow: Color3.fromRGB(120, 255, 150) },
 };
 const colors = (node.Type === "Category" ? categoryPalette[node.Id] : palette[node.UpgradeId ?? ""]) ?? {
  icon: Assets.upgrades,
  top: Color3.fromRGB(150, 155, 175),
  bottom: Color3.fromRGB(55, 60, 85),
  glow: Color3.fromRGB(155, 165, 200),
 };
 const hexTop = () => state.purchased() ? Color3.fromRGB(255, 226, 90) : colors.top;
 const hexBottom = () => state.purchased() ? Color3.fromRGB(255, 150, 20) : colors.bottom;
 const nodeIcon = colors.icon;

 return create("Frame")({
  Name: node.Id,
  Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
  Position: () => UDim2.fromOffset(position.X, position.Y + revealY()),
  BackgroundTransparency: 1,
  Visible: state.visible,
  ZIndex: 2,
  [0]: create("UIScale")({ Scale: appearScale }),
  [1]: create("ImageLabel")({
   Name: "HexGlow",
   Size: UDim2.fromOffset(190, 188),
   Position: UDim2.fromOffset((NODE_WIDTH - 190) / 2, -18),
   BackgroundTransparency: 1,
   Image: HEX_GLOW,
   ImageColor3: colors.glow,
   ImageTransparency: () => state.canBuy() ? 0.12 : state.purchased() ? 0.52 : 0.82,
   ScaleType: Enum.ScaleType.Fit,
   ZIndex: 1,
  }),
  [2]: create("ImageLabel")({
   Name: "HexFill",
   Size: UDim2.fromOffset(132, 152),
   Position: UDim2.fromOffset((NODE_WIDTH - 132) / 2, 0),
   BackgroundTransparency: 1,
   Image: HEX_FILL,
   ImageColor3: Color3.fromRGB(255, 255, 255),
   ScaleType: Enum.ScaleType.Fit,
   ZIndex: 2,
   [0]: create("UIGradient")({
    Rotation: 90,
    Color: () => new ColorSequence(hexTop(), hexBottom()),
   }),
  }),
  [3]: create("ImageLabel")({
   Name: "HexFrame",
   Size: UDim2.fromOffset(132, 152),
   Position: UDim2.fromOffset((NODE_WIDTH - 132) / 2, 0),
   BackgroundTransparency: 1,
   Image: HEX_FRAME,
   ImageColor3: Color3.fromRGB(255, 255, 255),
   ImageTransparency: () => state.canBuy() ? 0 : 0.16,
   ScaleType: Enum.ScaleType.Fit,
   ZIndex: 5,
  }),
  [4]: create("ImageLabel")({
   Name: "UpgradeIcon",
   Size: UDim2.fromOffset(58, 58),
   Position: UDim2.fromOffset((NODE_WIDTH - 58) / 2, 29),
   BackgroundTransparency: 1,
   Image: nodeIcon,
   ScaleType: Enum.ScaleType.Fit,
   ImageColor3: Color3.fromRGB(250, 250, 255),
   ZIndex: 6,
  }),
  [5]: create("TextLabel")({
   Name: "NodeLevel",
   Size: UDim2.fromOffset(112, 22),
   Position: UDim2.fromOffset((NODE_WIDTH - 112) / 2, 91),
   BackgroundTransparency: 1,
   Text: () => node.Type === "Upgrade" ? (state.purchased() ? "OWNED" : state.nodeStatus()) : state.purchased() ? "UNLOCKED" : state.nodeStatus(),
   TextColor3: () => state.canBuy() ? Color3.fromRGB(205, 255, 205) : state.purchased() ? Color3.fromRGB(255, 240, 175) : state.statusColor(),
   TextSize: 11,
   FontFace: Theme.fonts.bold,
   ZIndex: 7,
  }),
  [6]: create("TextLabel")({
   Name: "UpgradeName",
   Size: UDim2.fromOffset(NODE_WIDTH + 12, 24),
   Position: UDim2.fromOffset(-6, 151),
   BackgroundTransparency: 1,
   Text: nodeTitle(node),
   TextColor3: Color3.fromRGB(245, 245, 255),
   TextSize: 14,
   FontFace: Theme.fonts.bold,
   TextWrapped: true,
   ZIndex: 7,
  }),
  [7]: create("Frame")({
   Name: "GemCost",
   Size: UDim2.fromOffset(NODE_WIDTH, 24),
   Position: UDim2.fromOffset(0, 177),
   BackgroundTransparency: 1,
   ZIndex: 7,
   [0]: create("ImageLabel")({
    Size: UDim2.fromOffset(18, 18),
    Position: UDim2.fromOffset(29, 3),
    BackgroundTransparency: 1,
    Image: Assets.gem,
    ScaleType: Enum.ScaleType.Fit,
    ZIndex: 8,
   }),
   [1]: create("TextLabel")({
    Size: UDim2.fromOffset(88, 22),
    Position: UDim2.fromOffset(51, 1),
    BackgroundTransparency: 1,
    Text: () => state.purchased() ? "OWNED" : formatGrouped(state.cost()),
    TextColor3: () => state.canBuy() ? Color3.fromRGB(160, 255, 175) : Color3.fromRGB(220, 220, 235),
    TextSize: 13,
    FontFace: Theme.fonts.bold,
    TextXAlignment: Enum.TextXAlignment.Left,
    ZIndex: 8,
   }),
  }),
  [8]: create("ImageLabel")({
   Name: "LockedShade",
   Size: UDim2.fromOffset(132, 152),
   Position: UDim2.fromOffset((NODE_WIDTH - 132) / 2, 0),
   BackgroundTransparency: 1,
   Image: "rbxassetid://100236140403901",
   ImageColor3: Color3.fromRGB(8, 10, 18),
   ImageTransparency: () => state.parentPurchased() && !state.lockedByRebirth() ? 1 : 0.42,
   ScaleType: Enum.ScaleType.Fit,
   ZIndex: 8,
  }),
  [9]: create("ImageLabel")({
   Name: "LockIcon",
   Size: UDim2.fromOffset(28, 28),
   Position: UDim2.fromOffset((NODE_WIDTH - 28) / 2, 57),
   BackgroundTransparency: 1,
   Image: Assets.lock,
   ScaleType: Enum.ScaleType.Fit,
   ImageTransparency: () => state.parentPurchased() && !state.lockedByRebirth() ? 1 : 0,
   ZIndex: 9,
  }),
  [10]: create("TextButton")({
   Name: "Select",
   Size: UDim2.fromOffset(132, 152),
   Position: UDim2.fromOffset((NODE_WIDTH - 132) / 2, 0),
   BackgroundTransparency: 1,
   Text: "",
   AutoButtonColor: false,
   ZIndex: 10,
   [0]: create("UIScale")({ Scale: buttonScale }),
   Activated: () => {
    if (!canSelect()) return;
    selectNode(UserInputService.GetLastInputType() === Enum.UserInputType.Touch ? node.Id : undefined);
    if (node.Type === "Category") {
     if (state.purchased()) selectedCategoryForNode(node.Id as UpgradeCategoryId);
     else UpgradeController.unlockCategory(node.Id as UpgradeCategoryId);
    } else if (node.UpgradeId && node.Level && state.canBuy()) {
     const def = getUpgrade(node.UpgradeId);
     if (def) UpgradeController.buy(def.Name + " " + toRomanNumeral(node.Level));
    }
   },
   MouseEnter: () => { buttonTarget(1.07); setHoveredNode(node.Id); },
   MouseLeave: () => { buttonTarget(1); setHoveredNode(undefined); },
   MouseButton1Down: () => buttonTarget(0.93),
   MouseButton1Up: () => buttonTarget(1.04),
  }),
 });
}

function buildMap(
	nodes: readonly UpgradeTreeNode[],
	active: () => boolean,
	selectNode: (id: string | undefined) => void,
	setHoveredNode: (id: string | undefined) => void,
	selectedCategoryForNode: (id: UpgradeCategoryId) => void,
	canSelect: () => boolean,
	zoom: () => number,
	panX: () => number,
	panY: () => number,
) {
	const positions = calculateRadialPositions(nodes);
	const metrics = measureRadialTree(positions);
	const children: Record<number, Instance> = {
		[0]: create("UIScale")({ Scale: zoom }),
	};


	const nodeStates = new Map<string, ReturnType<typeof getNodeState>>();
	let nodeIndex = 100;
	for (const node of nodes) {
		const center = positions.get(node.Id) ?? Vector2.zero;
		const state = getNodeState(node, active);
		nodeStates.set(node.Id, state);
		const x = CANVAS_PADDING + center.X - metrics.minX - NODE_WIDTH / 2;
		const y = CANVAS_PADDING + center.Y - metrics.minY - NODE_HEIGHT / 2;
		children[nodeIndex] = UpgradeNodeCard(
			node,
			state,
			new Vector2(x, y),
			nodeIndex - 100,
			selectNode,
			setHoveredNode,
			canSelect,
			selectedCategoryForNode,
		);
		nodeIndex++;
	}

	const canvas = create("Frame")({
		Name: "UpgradeCanvas",
		Size: UDim2.fromOffset(metrics.width, metrics.height),
		Position: () => UDim2.fromOffset(panX(), panY()),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ClipsDescendants: false,
		ZIndex: 1,
		...children,
	});

	const rootNode = nodes.find((node) => !node.Parent);
	const rootPosition = rootNode ? positions.get(rootNode.Id) ?? Vector2.zero : Vector2.zero;
	return {
		canvas,
		states: nodeStates,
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
	const hoveredNodeId = source<string | undefined>(undefined);
	const draggedThisPress = source(false);
	const zoom = source(1);
	const panX = source(0);
	const panY = source(0);
	let currentNodes: readonly UpgradeTreeNode[] = MAIN_UPGRADE_TREE;
	let currentNodeStates = new Map<string, ReturnType<typeof getNodeState>>();
	function getCurrentNodes(): readonly UpgradeTreeNode[] {
		return currentNodes;
	}

	const gemsSource = PlayerDataStore.getWhen<number>(open, ["Gems"]);
	const detailNodeId = () => hoveredNodeId() ?? selectedNodeId();

	const viewportChildren: Record<number, Instance> = {};

	const viewport = create("Frame")({
		Name: "TreeViewport",
		Size: UDim2.fromScale(1, 1),
		Position: UDim2.fromScale(0, 0),
		BackgroundColor3: Color3.fromRGB(7, 10, 20),
		BackgroundTransparency: 0,
		BorderSizePixel: 0,
		ClipsDescendants: true,
		Active: true,
		ZIndex: 1,
		...viewportChildren,
	});

	const gemsCounter = create("Frame")({
		Name: "GemCounter",
		Size: UDim2.fromOffset(238, 84),
		Position: new UDim2(1, -24, 0, 18),
		AnchorPoint: new Vector2(1, 0),
		BackgroundTransparency: 1,
		ZIndex: 30,
		[0]: CounterDisplay({
			name: "GemCounterDisplay",
			caption: "GEMS",
			icon: Assets.gem,
			value: () => formatCompact(gemsSource() ?? 0),
			scale: () => 1,
			width: 238,
			gradient: new ColorSequence(Color3.fromRGB(245, 245, 245), Color3.fromRGB(165, 165, 165)),
			strokeColor: Color3.fromRGB(8, 8, 9),
		}),
	});

	const detailPanel = create("Frame")({
		Name: "SkillInfo",
		Size: UDim2.fromOffset(620, 260),
		Position: UDim2.fromOffset(0, 0),
		BackgroundColor3: Color3.fromRGB(24, 24, 34),
		BackgroundTransparency: 0,
		BorderSizePixel: 0,
		Visible: () => detailNodeId() !== undefined,
		ZIndex: 50,
		[0]: create("ImageLabel")({
			Name: "StudTexture",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Image: STUD_TEXTURE,
			ImageTransparency: 0.85,
			ScaleType: Enum.ScaleType.Tile,
			TileSize: UDim2.fromOffset(75, 75),
			ZIndex: 50,
		}),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(255, 255, 255), Thickness: 3 }),
		[2]: create("ImageLabel")({
			Name: "DetailGlow",
			Size: UDim2.fromOffset(230, 230),
			Position: UDim2.fromOffset(122, 130),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: HEX_GLOW,
			ImageColor3: Color3.fromRGB(210, 140, 255),
			ImageTransparency: 0.35,
			ZIndex: 51,
		}),
		[3]: create("ImageLabel")({
			Name: "DetailHex",
			Size: UDim2.fromOffset(196, 226),
			Position: UDim2.fromOffset(122, 130),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: HEX_FILL,
			ScaleType: Enum.ScaleType.Fit,
			ZIndex: 52,
			[0]: create("UIGradient")({
				Rotation: 90,
				Color: new ColorSequence(Color3.fromRGB(210, 140, 255), Color3.fromRGB(110, 30, 200)),
			}),
		}),
		[4]: create("ImageLabel")({
			Name: "DetailHexFrame",
			Size: UDim2.fromOffset(196, 226),
			Position: UDim2.fromOffset(122, 130),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: HEX_FRAME,
			ZIndex: 53,
		}),
		[5]: create("ImageLabel")({
			Name: "DetailIcon",
			Size: UDim2.fromOffset(140, 140),
			Position: UDim2.fromOffset(122, 130),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: Assets.upgrades,
			ScaleType: Enum.ScaleType.Fit,
			ZIndex: 54,
		}),
		[6]: create("TextLabel")({
			Name: "DetailTitle",
			Size: UDim2.fromOffset(350, 42),
			Position: UDim2.fromOffset(238, 12),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				return node ? string.upper(nodeTitle(node)) : "";
			},
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextSize: 30,
			FontFace: Theme.fonts.display,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 55,
		}),
		[7]: create("TextLabel")({
			Name: "DetailPath",
			Size: UDim2.fromOffset(350, 24),
			Position: UDim2.fromOffset(238, 52),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				return node ? (node.Type === "Category" ? "SPECIALIZATION PATH" : "UPGRADE PATH") : "";
			},
			TextColor3: Color3.fromRGB(170, 170, 172),
			TextSize: 16,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 55,
		}),
		[8]: create("Frame")({
			Name: "LevelBar",
			Size: UDim2.fromOffset(356, 26),
			Position: UDim2.fromOffset(238, 84),
			BackgroundColor3: Color3.fromRGB(45, 45, 60),
			BorderSizePixel: 0,
			ZIndex: 55,
			[0]: create("Frame")({
				Name: "Fill",
				Size: () => {
					const id = detailNodeId();
					const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
					const state = id ? currentNodeStates.get(id) : undefined;
					if (!node || !state || node.Type !== "Upgrade") return UDim2.fromScale(state?.purchased() ? 1 : 0, 1);
					return UDim2.fromScale(math.clamp(state.level() / math.max(state.nodeLevel, 1), 0, 1), 1);
				},
				BackgroundColor3: Color3.fromRGB(165, 100, 255),
				BorderSizePixel: 0,
				ZIndex: 56,
			}),
			[1]: create("UIStroke")({ Color: Color3.fromRGB(255, 255, 255), Thickness: 2 }),
			[2]: create("TextLabel")({
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: () => {
					const id = detailNodeId();
					const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
					const state = id ? currentNodeStates.get(id) : undefined;
					return node && state ? (node.Type === "Category" ? (state.purchased() ? "UNLOCKED" : "NOT UNLOCKED") : "LEVEL " + state.level() + " / " + state.nodeLevel) : "";
				},
				TextColor3: Color3.fromRGB(255, 255, 255),
				TextSize: 16,
				FontFace: Theme.fonts.bold,
				ZIndex: 57,
			}),
		}),
		[9]: create("TextLabel")({
			Name: "Now",
			Size: UDim2.fromOffset(356, 24),
			Position: UDim2.fromOffset(238, 126),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				const state = id ? currentNodeStates.get(id) : undefined;
				return node && state ? "NOW:  " + nodeDescription(node) : "";
			},
			TextColor3: Color3.fromRGB(220, 220, 220),
			TextSize: 14,
			FontFace: Theme.fonts.regular,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextWrapped: true,
			ZIndex: 55,
		}),
		[10]: create("TextLabel")({
			Name: "Next",
			Size: UDim2.fromOffset(356, 24),
			Position: UDim2.fromOffset(238, 154),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				const state = id ? currentNodeStates.get(id) : undefined;
				return node && state ? (state.purchased() ? "OWNED" : "NEXT:  " + state.subtitle()) : "";
			},
			TextColor3: Color3.fromRGB(120, 255, 120),
			TextSize: 14,
			FontFace: Theme.fonts.regular,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextWrapped: true,
			ZIndex: 55,
		}),
		[11]: create("TextLabel")({
			Name: "Cost",
			Size: UDim2.fromOffset(356, 24),
			Position: UDim2.fromOffset(238, 184),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				const state = id ? currentNodeStates.get(id) : undefined;
				return state ? (state.purchased() ? "" : "COST:  " + formatGrouped(state.cost()) + " GEMS") : "";
			},
			TextColor3: () => {
				const id = detailNodeId();
				const state = id ? currentNodeStates.get(id) : undefined;
				return state && state.canBuy() ? Color3.fromRGB(255, 255, 255) : Color3.fromRGB(255, 110, 110);
			},
			TextSize: 16,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 55,
		}),
		[12]: create("TextLabel")({
			Name: "Requirement",
			Size: UDim2.fromOffset(356, 24),
			Position: UDim2.fromOffset(238, 218),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				return id ? currentNodeStates.get(id)?.status() ?? "" : "";
			},
			TextColor3: Color3.fromRGB(255, 110, 110),
			TextSize: 13,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 55,
		}),
	});

	const bottomClose = SimButton({
		name: "CloseUpgradeTree",
		text: "CLOSE",
		size: UDim2.fromOffset(190, 54),
		position: new UDim2(0.5, 0, 1, -18),
		anchorPoint: new Vector2(0.5, 1),
		textSize: 25,
		color: Color3.fromRGB(170, 42, 48),
		gradient: new ColorSequence(Color3.fromRGB(245, 104, 104), Color3.fromRGB(142, 24, 31)),
		strokeColor: Color3.fromRGB(5, 5, 6),
		onClick: () => {
			selectedCategory(undefined);
			selectedNodeId(undefined);
			hoveredNodeId(undefined);
			UiStore.close();
		},
	});
	raiseZIndex(bottomClose, 30);

	let disposeMap: (() => void) | undefined;
	effect(() => {
		const isOpen = open();
		const category = selectedCategory();

		disposeMap?.();
		disposeMap = undefined;
		selectedNodeId(undefined);
		hoveredNodeId(undefined);

		if (!isOpen) return;

		currentNodes = category ? CATEGORY_UPGRADE_TREES[category] : MAIN_UPGRADE_TREE;
		const [destroyMap, map] = root(() => {
			const built = buildMap(
				currentNodes,
				open,
				(id) => selectedNodeId(id),
				(id) => hoveredNodeId(id),
				(id) => selectedCategory(id),
				() => !draggedThisPress(),
				zoom,
				panX,
				panY,
			);
			currentNodeStates = built.states;
			cleanup(() => built.canvas.Destroy());
			return built;
		});

		map.canvas.Parent = viewport;
		disposeMap = destroyMap;

		const viewportSize = viewport.AbsoluteSize;
		const fallbackSize = new Vector2(1280, 720);
		const width = viewportSize.X > 0 ? viewportSize.X : fallbackSize.X;
		const height = viewportSize.Y > 0 ? viewportSize.Y : fallbackSize.Y - HEADER_HEIGHT;
		const initialZoom = 0.9;
		zoom(initialZoom);
		panX(width / 2 - map.rootX * initialZoom);
		panY(height / 2 - map.rootY * initialZoom);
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
		if (input.UserInputType !== Enum.UserInputType.MouseButton1 && input.UserInputType !== Enum.UserInputType.Touch) return;
		const pointer = input.UserInputType === Enum.UserInputType.Touch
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
			const canvasX = (localMouse.X - panX()) / oldZoom;
			const canvasY = (localMouse.Y - panY()) / oldZoom;
			zoom(newZoom);
			panX(localMouse.X - canvasX * newZoom);
			panY(localMouse.Y - canvasY * newZoom);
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
					const newZoom = math.clamp(pinchStartZoom * distance / pinchStartDistance, MIN_ZOOM, MAX_ZOOM);
					if (newZoom !== oldZoom) {
						const localMidpoint = midpoint.sub(viewport.AbsolutePosition);
						const canvasX = (localMidpoint.X - panX()) / oldZoom;
						const canvasY = (localMidpoint.Y - panY()) / oldZoom;
						panX(localMidpoint.X - canvasX * newZoom);
						panY(localMidpoint.Y - canvasY * newZoom);
						zoom(newZoom);
					}
				}
				return;
			}
		}

		const isMouseMove = input.UserInputType === Enum.UserInputType.MouseMovement && pointerDown && activeTouch === undefined;
		const isTouchMove = input.UserInputType === Enum.UserInputType.Touch && pointerDown && activeTouch === input;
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
		panX(panX() + delta.X);
		panY(panY() + delta.Y);
	});
	const inputEnded = UserInputService.InputEnded.Connect((input) => {
		if (input.UserInputType === Enum.UserInputType.Touch) {
			touchPositions.delete(input);
			if (touchPositions.size() < 2) pinchStartDistance = 0;
		}
		if (input.UserInputType === Enum.UserInputType.MouseButton1 || (input.UserInputType === Enum.UserInputType.Touch && activeTouch === input)) {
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

	const infoFollow = RunService.RenderStepped.Connect(() => {
		if (!open() || !detailNodeId()) return;
		const pointer = UserInputService.GetMouseLocation();
		const viewportSize = workspace.CurrentCamera?.ViewportSize ?? new Vector2(1280, 720);
		const scale = math.clamp(viewportSize.Y / 1080, 0.5, 1.4);
		let x = pointer.X + 28;
		let y = pointer.Y - 130 * scale;
		if (x + 620 * scale > viewportSize.X) x = pointer.X - 648 * scale;
		y = math.clamp(y, 10, viewportSize.Y - 260 * scale - 10);
		detailPanel.Position = UDim2.fromOffset(x, y);
		detailPanel.Size = UDim2.fromOffset(620 * scale, 260 * scale);
	});
	cleanup(() => infoFollow.Disconnect());

	const zoomBy = (factor: number) => {
		const oldZoom = zoom();
		const newZoom = math.clamp(oldZoom * factor, MIN_ZOOM, MAX_ZOOM);
		if (newZoom === oldZoom) return;
		const center = viewport.AbsoluteSize.div(2);
		const canvasX = (center.X - panX()) / oldZoom;
		const canvasY = (center.Y - panY()) / oldZoom;
		panX(center.X - canvasX * newZoom);
		panY(center.Y - canvasY * newZoom);
		zoom(newZoom);
	};

	const zoomControls = create("Frame")({
		Name: "ZoomControls",
		Size: UDim2.fromOffset(58, 174),
		Position: new UDim2(0, 18, 0.5, 0),
		AnchorPoint: new Vector2(0, 0.5),
		BackgroundColor3: Color3.fromRGB(17, 22, 40),
		BackgroundTransparency: 0.12,
		BorderSizePixel: 0,
		ZIndex: 8,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(130, 155, 220),
			Transparency: 0.48,
			Thickness: 1.5,
		}),
		[2]: create("TextButton")({
			Name: "ZoomIn",
			Size: UDim2.fromOffset(42, 42),
			Position: UDim2.fromOffset(8, 8),
			BackgroundColor3: Color3.fromRGB(35, 83, 145),
			Text: "+",
			TextColor3: Color3.fromRGB(240, 248, 255),
			TextSize: 30,
			FontFace: Theme.fonts.display,
			AutoButtonColor: true,
			ZIndex: 9,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 8) }),
			Activated: () => zoomBy(1.2),
		}),
		[3]: create("TextButton")({
			Name: "ZoomOut",
			Size: UDim2.fromOffset(42, 42),
			Position: UDim2.fromOffset(8, 58),
			BackgroundColor3: Color3.fromRGB(35, 83, 145),
			Text: "−",
			TextColor3: Color3.fromRGB(240, 248, 255),
			TextSize: 30,
			FontFace: Theme.fonts.display,
			AutoButtonColor: true,
			ZIndex: 9,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 8) }),
			Activated: () => zoomBy(1 / 1.2),
		}),
		[4]: create("TextButton")({
			Name: "Center",
			Size: UDim2.fromOffset(42, 42),
			Position: UDim2.fromOffset(8, 108),
			BackgroundColor3: Color3.fromRGB(115, 82, 45),
			Text: "⌖",
			TextColor3: Color3.fromRGB(255, 230, 160),
			TextSize: 27,
			FontFace: Theme.fonts.display,
			AutoButtonColor: true,
			ZIndex: 9,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 8) }),
			Activated: () => {
				zoom(0.9);
				const center = viewport.AbsoluteSize.div(2);
				panX(center.X - 260);
				panY(center.Y - 260);
			},
		}),
	});

	const background = create("Frame")({
		Name: "ConstellationBackground",
		Size: UDim2.fromScale(1, 1),
		BackgroundColor3: Color3.fromRGB(7, 10, 20),
		BorderSizePixel: 0,
		ZIndex: 0,
		[0]: create("ImageLabel")({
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
		[0]: background,
		[1]: viewport,
		[2]: detailPanel,
		[3]: bottomClose,
		[4]: gemsCounter,
	});
}
