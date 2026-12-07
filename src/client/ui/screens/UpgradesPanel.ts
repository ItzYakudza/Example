import { cleanup, create, effect, root, source, spring } from "@rbxts/vide";
import { Lighting, RunService, TweenService, UserInputService, Workspace } from "@rbxts/services";
import { UpgradeController } from "client/controllers/UpgradeController";
import { SimButton } from "client/ui/components/SimButton";
import { CounterDisplay } from "client/ui/components/CounterDisplay";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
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
} from "shared/config/UpgradeTree";
import { formatCompact, formatGrouped } from "shared/utils/FormatNumber";

const NODE_WIDTH = 148;
const NODE_HEIGHT = 168;
const CANVAS_PADDING = 260;
const HEX_FILL = "rbxassetid://100236140403901";
const HEX_FRAME = "rbxassetid://117026475691862";
const HEX_GLOW = "rbxassetid://102527559853138";
const STUD_TEXTURE = "rbxassetid://112234904981076";
const HEADER_HEIGHT = 0;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 1.8;
const PAN_MARGIN_RATIO = 0.45;
const UI_FONT = Font.fromEnum(Enum.Font.GothamBlack);

interface CanvasMetrics {
	width: number;
	height: number;
	minX: number;
	minY: number;
}

const HEX_STEP_X = 137;
const HEX_STEP_Y = 157;

function calculateRadialPositions(nodes: readonly UpgradeTreeNode[]): Map<string, Vector2> {
	const positions = new Map<string, Vector2>();
	for (const node of nodes) {
		positions.set(node.Id, new Vector2((node.X + node.Y * 0.5) * HEX_STEP_X, node.Y * HEX_STEP_Y));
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
	return node.Type === "Category" ? categoryUpgradeKey(node.Id as UpgradeCategoryId) : node.UpgradeId!;
}

function nodeTitle(node: UpgradeTreeNode): string {
	if (node.Type === "Category") return getUpgradeCategory(node.Id)?.Name ?? node.Id;
	const def = node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	if (!def) return node.Id;
	const nodeLevel = node.Level ?? 1;
	return string.upper(`${def.Name} ${toRomanNumeral(nodeLevel)}`);
}

function getNodeState(node: UpgradeTreeNode, active: () => boolean) {
	const def: UpgradeDef | undefined = node.Type === "Upgrade" && node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	const categoryDef = node.Type === "Category" ? getUpgradeCategory(node.Id) : undefined;
	const nodeLevel = node.Level ?? 1;
	const tierTargets = def ? upgradeTierTargets(def.MaxLevel) : [];
	const targetLevel = def ? tierTargets[nodeLevel - 1] ?? node.TargetLevel ?? nodeLevel : nodeLevel;
	const previousTargetLevel = nodeLevel === 1 ? 0 : tierTargets[nodeLevel - 2] ?? targetLevel - 1;
	const tierCount = def ? upgradeTierCount(def.MaxLevel) : nodeLevel;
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
		(parentLevel?.() ?? 0) >= (parentNode.Type === "Category" ? 1 : (parentNode.TargetLevel ?? parentNode.Level ?? 1));
	const purchased = () => (categoryDef ? level() > 0 : targetLevel <= level());
	const tierProgress = () => {
		if (!def) return level();
		let progress = 0;
		for (const target of tierTargets) if (level() >= target) progress++;
		return progress;
	};
	const visible = () => purchased() || parentPurchased();
	const lockedByRebirth = () => def !== undefined && (rebirths() ?? 0) < def.RequiredRebirths;
	const cost = () => (def ? upgradeTierCost(def, nodeLevel, level()) : (categoryDef?.BaseCost ?? 0));
	const canBuy = () => {
		if (!visible() || !parentPurchased() || (gems() ?? 0) < cost()) return false;
		if (categoryDef) return !purchased();
		return def !== undefined && !purchased() && level() >= previousTargetLevel && level() < targetLevel && !lockedByRebirth();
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
		return purchased() ? def.Describe(targetLevel) : def.Describe(level()) + "  →  " + def.Describe(targetLevel);
	};

	return {
		def,
		categoryDef,
		nodeLevel,
		targetLevel,
		previousTargetLevel,
		tierCount,
		tierProgress,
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
 spinners: UIGradient[],
 getSelectedNode: () => string | undefined,
) {
 const appearTarget = source(0);
 const [appearScale] = spring(appearTarget, 0.18, 0.7);
 const revealTarget = source(18);
 const [revealY] = spring(revealTarget, 0.18, 0.68);
 const buttonAnimation = useButtonAnimation();
 const isHovered = source(false);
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
 const ringSpin = create("UIGradient")({
  Name: "Spin",
  Rotation: 0,
  Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(255, 255, 255)),
 });
 spinners.push(ringSpin);

 const nodeFrame = create("Frame")({
  Name: node.Id,
  Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
  Position: () => UDim2.fromOffset(position.X, position.Y + revealY()),
  BackgroundTransparency: 1,
  Visible: state.visible,
  ZIndex: 2,
  [0]: create("UIScale")({ Scale: appearScale }),
  [1]: create("ImageLabel")({
   Name: "HexGlow",
   Size: UDim2.fromOffset(205, 198),
   Position: UDim2.fromOffset((NODE_WIDTH - 205) / 2, -20),
   BackgroundTransparency: 1,
   Image: HEX_GLOW,
   ImageColor3: () => isHovered() ? Color3.fromRGB(255, 255, 255) : colors.glow,
   ImageTransparency: () => isHovered() ? 0.05 : state.canBuy() ? 0.12 : state.purchased() ? 0.52 : 0.82,
   ScaleType: Enum.ScaleType.Fit,
   ZIndex: 1,
  }),
  [2]: create("ImageLabel")({
   Name: "HexFill",
   Size: UDim2.fromOffset(132, 152),
   Position: UDim2.fromOffset((NODE_WIDTH - 132) / 2, 8),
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
   Position: UDim2.fromOffset((NODE_WIDTH - 132) / 2, 8),
   BackgroundTransparency: 1,
   Image: HEX_FRAME,
   ImageColor3: Color3.fromRGB(255, 255, 255),
   ImageTransparency: () => state.canBuy() ? 0 : 0.16,
   ScaleType: Enum.ScaleType.Fit,
   ZIndex: 5,
   [0]: ringSpin,
  }),
  [4]: create("ImageLabel")({
   Name: "UpgradeIcon",
   Size: UDim2.fromOffset(60, 60),
   Position: UDim2.fromOffset((NODE_WIDTH - 60) / 2, 34),
   BackgroundTransparency: 1,
   Image: nodeIcon,
   ScaleType: Enum.ScaleType.Fit,
   ImageColor3: Color3.fromRGB(250, 250, 255),
   ZIndex: 6,
  }),
  [5]: create("TextLabel")({
   Name: "NodeLevel",
    Size: UDim2.fromOffset(116, 18),
    Position: UDim2.fromOffset((NODE_WIDTH - 116) / 2, 13),
   BackgroundTransparency: 1,
   Text: () => node.Type === "Category" ? (state.purchased() ? "PATH OPEN" : "OPEN PATH") : state.purchased() ? "OWNED" : "UPGRADE",
   TextColor3: () => state.canBuy() ? Color3.fromRGB(205, 255, 205) : state.purchased() ? Color3.fromRGB(255, 240, 175) : state.statusColor(),
   TextSize: 11,
    FontFace: UI_FONT,
    TextScaled: true,
    TextWrapped: false,
    TextXAlignment: Enum.TextXAlignment.Center,
    TextYAlignment: Enum.TextYAlignment.Center,
    ZIndex: 11,
    [0]: create("UITextSizeConstraint")({ MinTextSize: 8, MaxTextSize: 11 }),
  }),
  [6]: create("TextLabel")({
   Name: "UpgradeName",
    Size: UDim2.fromOffset(116, 34),
    Position: UDim2.fromOffset((NODE_WIDTH - 116) / 2, 101),
   BackgroundTransparency: 1,
   Text: nodeTitle(node),
   TextColor3: Color3.fromRGB(245, 245, 255),
   TextSize: 12,
    FontFace: UI_FONT,
    TextWrapped: true,
    TextScaled: true,
    TextXAlignment: Enum.TextXAlignment.Center,
    TextYAlignment: Enum.TextYAlignment.Center,
    ZIndex: 11,
    [0]: create("UITextSizeConstraint")({ MinTextSize: 8, MaxTextSize: 12 }),
  }),
  [7]: create("Frame")({
   Name: "GemCost",
    Size: UDim2.fromOffset(112, 20),
    Position: UDim2.fromOffset((NODE_WIDTH - 112) / 2, 140),
    BackgroundTransparency: 1,
    ZIndex: 11,
   [0]: create("ImageLabel")({
     Size: UDim2.fromOffset(16, 16),
     Position: UDim2.fromOffset(0, 2),
    BackgroundTransparency: 1,
    Image: Assets.gem,
    ScaleType: Enum.ScaleType.Fit,
     ZIndex: 12,
    }),
    [1]: create("TextLabel")({
     Size: UDim2.fromOffset(88, 18),
     Position: UDim2.fromOffset(20, 1),
    BackgroundTransparency: 1,
    Text: () => state.purchased() ? "OWNED" : formatGrouped(state.cost()),
    TextColor3: () => state.canBuy() ? Color3.fromRGB(160, 255, 175) : Color3.fromRGB(220, 220, 235),
    TextSize: 11,
     FontFace: UI_FONT,
     TextScaled: true,
     TextXAlignment: Enum.TextXAlignment.Left,
     TextYAlignment: Enum.TextYAlignment.Center,
     ZIndex: 12,
     [0]: create("UITextSizeConstraint")({ MinTextSize: 7, MaxTextSize: 11 }),
   }),
  }),
  [8]: create("ImageLabel")({
   Name: "LockedShade",
   Size: UDim2.fromOffset(132, 152),
   Position: UDim2.fromOffset((NODE_WIDTH - 132) / 2, 8),
   BackgroundTransparency: 1,
   Image: "rbxassetid://100236140403901",
   ImageColor3: Color3.fromRGB(8, 10, 18),
   ImageTransparency: () => state.parentPurchased() && !state.lockedByRebirth() ? 1 : 0.42,
   ScaleType: Enum.ScaleType.Fit,
   ZIndex: 4,
  }),
  [9]: create("ImageLabel")({
   Name: "LockIcon",
   Size: UDim2.fromOffset(28, 28),
   Position: UDim2.fromOffset((NODE_WIDTH - 28) / 2, 64),
   BackgroundTransparency: 1,
   Image: Assets.lock,
   ScaleType: Enum.ScaleType.Fit,
   ImageTransparency: () => state.parentPurchased() && !state.lockedByRebirth() ? 1 : 0,
   ZIndex: 9,
  }),
  [10]: create("TextButton")({
   Name: "Select",
   Size: UDim2.fromOffset(132, 152),
   Position: UDim2.fromOffset((NODE_WIDTH - 132) / 2, 8),
   BackgroundTransparency: 1,
   Text: "",
   AutoButtonColor: false,
   ZIndex: 10,
   [0]: create("UIScale")({ Scale: buttonAnimation.scale }),
   Activated: () => {
    if (!canSelect()) return;
    const touchInput = UserInputService.GetLastInputType() === Enum.UserInputType.Touch;
    if (touchInput && getSelectedNode() !== node.Id) {
     selectNode(node.Id);
     return;
    }
    selectNode(touchInput ? node.Id : undefined);
    if (node.Type === "Category") {
     if (state.purchased()) selectedCategoryForNode(node.Id as UpgradeCategoryId);
     else UpgradeController.unlockCategory(node.Id as UpgradeCategoryId);
    } else if (node.UpgradeId && node.Level && state.canBuy()) {
     const def = getUpgrade(node.UpgradeId);
     if (def) UpgradeController.buy(def.Name + " " + toRomanNumeral(node.Level));
    }
   },
   MouseEnter: () => { isHovered(true); buttonAnimation.hover(); setHoveredNode(node.Id); },
   MouseLeave: () => { isHovered(false); buttonAnimation.idle(); setHoveredNode(undefined); },
   MouseButton1Down: () => buttonAnimation.press(),
   MouseButton1Up: () => buttonAnimation.hover(),
  }),
 });
 let wasPurchased = state.purchased();
 effect(() => {
  const purchased = state.purchased();
  if (purchased && !wasPurchased) {
   appearTarget(1.18);
   task.delay(0.2, () => { if (alive) appearTarget(1); });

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
    TweenService.Create(particle, new TweenInfo(0.6, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
     Position: UDim2.fromOffset(NODE_WIDTH / 2 + math.cos(angle) * distance, NODE_HEIGHT / 2 + math.sin(angle) * distance),
     Rotation: particle.Rotation + 150,
     BackgroundTransparency: 1,
     Size: UDim2.fromOffset(size * 0.3, size * 0.3),
    }).Play();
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
   floatingText.Text = node.Type === "Category" ? "UNLOCKED!" : "-" + formatGrouped(state.cost());
   floatingText.TextColor3 = node.Type === "Category" ? Color3.fromRGB(255, 226, 90) : Color3.fromRGB(255, 110, 110);
   floatingText.TextSize = 20;
   floatingText.TextStrokeColor3 = Color3.fromRGB(0, 0, 0);
   floatingText.TextStrokeTransparency = 0;
   floatingText.ZIndex = 21;
   floatingText.Parent = nodeFrame;
   TweenService.Create(floatingText, new TweenInfo(0.9, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
    Position: UDim2.fromOffset(NODE_WIDTH / 2, 8),
    TextTransparency: 1,
    TextStrokeTransparency: 1,
   }).Play();
   task.delay(0.95, () => floatingText.Destroy());
  }
  wasPurchased = purchased;
 });
 return nodeFrame;
}
function buildMap(
	nodes: readonly UpgradeTreeNode[],
	active: () => boolean,
	spinners: UIGradient[],
	selectNode: (id: string | undefined) => void,
	setHoveredNode: (id: string | undefined) => void,
	selectedCategoryForNode: (id: UpgradeCategoryId) => void,
	getSelectedNode: () => string | undefined,
	canSelect: () => boolean,
	zoom: () => number,
	panX: () => number,
	panY: () => number,
) {
	const positions = calculateRadialPositions(nodes);
	const hasHub = nodes === MAIN_UPGRADE_TREE;
	const metrics = measureRadialTree(positions, hasHub);
	const children: Record<number, Instance> = {
		[0]: create("UIScale")({ Scale: zoom }),
	};


	const nodeStates = new Map<string, ReturnType<typeof getNodeState>>();
	let nodeIndex = 100;
	if (hasHub) {
		const hubPosition = new Vector2(CANVAS_PADDING - metrics.minX - NODE_WIDTH / 2, CANVAS_PADDING - metrics.minY - NODE_HEIGHT / 2);
		const hubSpin = create("UIGradient")({
			Name: "Spin",
			Rotation: 0,
			Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(255, 255, 255)),
		});
		spinners.push(hubSpin);
		children[nodeIndex++] = create("Frame")({
			Name: "Hub",
			Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
			Position: UDim2.fromOffset(hubPosition.X, hubPosition.Y),
			BackgroundTransparency: 1,
			ZIndex: 5,
			[0]: create("ImageLabel")({
				Name: "Glow",
				Size: UDim2.fromOffset(205, 198),
				Position: UDim2.fromOffset(-36, -20),
				BackgroundTransparency: 1,
				Image: HEX_GLOW,
				ImageColor3: Color3.fromRGB(255, 226, 90),
				ImageTransparency: 0.35,
				ZIndex: 5,
			}),
			[1]: create("ImageLabel")({
				Name: "Hex",
				Size: UDim2.fromOffset(132, 152),
				BackgroundTransparency: 1,
				Image: HEX_FILL,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 6,
				[0]: create("UIGradient")({
					Rotation: 90,
					Color: new ColorSequence(Color3.fromRGB(255, 226, 90), Color3.fromRGB(255, 150, 20)),
				}),
			}),
			[2]: create("ImageLabel")({
				Name: "Ring",
				Size: UDim2.fromOffset(132, 152),
				BackgroundTransparency: 1,
				Image: HEX_FRAME,
				ZIndex: 7,
				[0]: hubSpin,
			}),
			[3]: create("ImageLabel")({
				Name: "Icon",
				Size: UDim2.fromOffset(72, 72),
				Position: UDim2.fromOffset(30, 30),
				BackgroundTransparency: 1,
				Image: Assets.upgrades,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 8,
			}),
			[4]: create("TextLabel")({
				Name: "HubLevel",
				Size: UDim2.fromOffset(100, 20),
				Position: UDim2.fromOffset(16, 20),
				BackgroundTransparency: 1,
				Text: () => {
					let total = 0;
					for (const node of nodes) {
						if (node.Type === "Upgrade") total += nodeStates.get(node.Id)?.level() ?? 0;
					}
					return "LV " + total;
				},
				TextColor3: Color3.fromRGB(255, 250, 200),
				TextSize: 18,
				FontFace: UI_FONT,
				ZIndex: 9,
			}),
			[5]: create("TextLabel")({
				Name: "HubName",
				Size: UDim2.fromOffset(112, 20),
				Position: UDim2.fromOffset(10, 104),
				BackgroundTransparency: 1,
				Text: "UPGRADES",
				TextColor3: Color3.fromRGB(255, 255, 255),
				TextSize: 14,
				FontFace: UI_FONT,
				ZIndex: 9,
			}),
		});
	}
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
			spinners,
			getSelectedNode,
		);
		nodeIndex++;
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

	const rootNode = nodes.find((node) => !node.Parent);
	const rootPosition = hasHub ? Vector2.zero : rootNode ? positions.get(rootNode.Id) ?? Vector2.zero : Vector2.zero;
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
	let blurInstance = Lighting.FindFirstChild("UpgradeTreeBlur");
	if (!blurInstance || !blurInstance.IsA("BlurEffect")) {
		blurInstance = new Instance("BlurEffect");
		blurInstance.Name = "UpgradeTreeBlur";
		blurInstance.Parent = Lighting;
	}
	const blur = blurInstance as BlurEffect;
	blur.Size = 0;
	effect(() => {
		const tween = TweenService.Create(blur, new TweenInfo(open() ? 0.3 : 0.25), { Size: open() ? 20 : 0 });
		tween.Play();
	});
	cleanup(() => { blur.Size = 0; });
	const selectedCategory = source<UpgradeCategoryId | undefined>(undefined);
	const selectedNodeId = source<string | undefined>(undefined);
	const hoveredNodeId = source<string | undefined>(undefined);
	const draggedThisPress = source(false);
	const spinners: UIGradient[] = [];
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
		Position: new UDim2(1, -24, 0, 18),
		AnchorPoint: new Vector2(1, 0),
		BackgroundTransparency: 1,
		ZIndex: 30,
		[0]: create("UIScale")({ Scale: 0.68 }),
		[1]: CounterDisplay({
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

	const detailScale = source(1);
	const detailPanel = create("Frame")({
		Name: "SkillInfo",
		Size: UDim2.fromOffset(760, 330),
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
			Size: UDim2.fromOffset(250, 250),
			Position: UDim2.fromOffset(126, 165),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: HEX_GLOW,
			ImageColor3: Color3.fromRGB(210, 140, 255),
			ImageTransparency: 0.35,
			ZIndex: 51,
		}),
		[3]: create("ImageLabel")({
			Name: "DetailHex",
			Size: UDim2.fromOffset(208, 240),
			Position: UDim2.fromOffset(126, 165),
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
			Size: UDim2.fromOffset(208, 240),
			Position: UDim2.fromOffset(126, 165),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: HEX_FRAME,
			ZIndex: 53,
		}),
		[5]: create("ImageLabel")({
			Name: "DetailIcon",
			Size: UDim2.fromOffset(154, 154),
			Position: UDim2.fromOffset(126, 165),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: Assets.upgrades,
			ScaleType: Enum.ScaleType.Fit,
			ZIndex: 54,
		}),
		[6]: create("TextLabel")({
			Name: "DetailTitle",
			Size: UDim2.fromOffset(480, 46),
			Position: UDim2.fromOffset(258, 16),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				return node ? string.upper(nodeTitle(node)) : "";
			},
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextSize: 34,
			FontFace: UI_FONT,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 55,
		}),
		[7]: create("TextLabel")({
			Name: "DetailPath",
			Size: UDim2.fromOffset(480, 26),
			Position: UDim2.fromOffset(258, 62),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				return node ? (node.Type === "Category" ? "SPECIALIZATION PATH" : "UPGRADE PATH") : "";
			},
			TextColor3: Color3.fromRGB(170, 170, 172),
			TextSize: 18,
			FontFace: UI_FONT,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 55,
		}),
		[8]: create("Frame")({
			Name: "LevelBar",
			Size: UDim2.fromOffset(470, 30),
			Position: UDim2.fromOffset(258, 98),
			BackgroundColor3: Color3.fromRGB(45, 45, 60),
			BorderSizePixel: 0,
			ZIndex: 55,
			[0]: create("Frame")({
				Name: "Fill",
				Size: () => {
					const id = detailNodeId();
					const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
					const state = id ? currentNodeStates.get(id) : undefined;
					if (!node || !state || node.Type !== "Upgrade" || !state.def) return UDim2.fromScale(state?.purchased() ? 1 : 0, 1);
					return UDim2.fromScale(math.clamp(state.tierProgress() / math.max(state.tierCount, 1), 0, 1), 1);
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
					return node && state ? (node.Type === "Category" ? (state.purchased() ? "UNLOCKED" : "NOT UNLOCKED") : "TIER " + state.tierProgress() + " / " + state.tierCount) : "";
				},
				TextColor3: Color3.fromRGB(255, 255, 255),
				TextSize: 18,
				FontFace: UI_FONT,
				ZIndex: 57,
			}),
		}),
		[9]: create("TextLabel")({
			Name: "Now",
			Size: UDim2.fromOffset(470, 38),
			Position: UDim2.fromOffset(258, 142),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				const state = id ? currentNodeStates.get(id) : undefined;
				if (!node || !state) return "";
				if (node.Type === "Category") return "NOW:  " + (state.purchased() ? "PATH UNLOCKED" : "Not unlocked yet");
				return "NOW:  " + (state.level() > 0 ? state.def?.Describe(state.level()) ?? "" : "Not learned yet");
			},
			TextColor3: Color3.fromRGB(220, 220, 220),
			TextSize: 17,
			FontFace: UI_FONT,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextWrapped: true,
			ZIndex: 55,
		}),
		[10]: create("TextLabel")({
			Name: "Next",
			Size: UDim2.fromOffset(470, 42),
			Position: UDim2.fromOffset(258, 184),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				const state = id ? currentNodeStates.get(id) : undefined;
				if (!node || !state) return "";
				if (state.purchased()) return node.Type === "Category" ? "PATH UNLOCKED" : "MAX LEVEL REACHED";
				if (node.Type === "Category") return "NEXT:  " + (state.categoryDef?.Description ?? "");
				return "NEXT:  " + (state.def?.Describe(state.targetLevel) ?? "");
			},
			TextColor3: Color3.fromRGB(120, 255, 120),
			TextSize: 17,
			FontFace: UI_FONT,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextWrapped: true,
			ZIndex: 55,
		}),
		[11]: create("TextLabel")({
			Name: "Cost",
			Size: UDim2.fromOffset(470, 32),
			Position: UDim2.fromOffset(258, 232),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				const state = id ? currentNodeStates.get(id) : undefined;
				return state ? (state.purchased() ? "" : "COST:  " + formatGrouped(state.cost()) + " GEMS" + ((state.gems() ?? 0) < state.cost() ? "  (NEED " + formatGrouped(state.cost() - (state.gems() ?? 0)) + " MORE)" : "")) : "";
			},
			TextColor3: () => {
				const id = detailNodeId();
				const state = id ? currentNodeStates.get(id) : undefined;
				return state && state.canBuy() ? Color3.fromRGB(255, 255, 255) : Color3.fromRGB(255, 110, 110);
			},
			TextSize: 16,
			FontFace: UI_FONT,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 55,
		}),
		[12]: create("TextLabel")({
			Name: "Requirement",
			Size: UDim2.fromOffset(470, 34),
			Position: UDim2.fromOffset(258, 274),
			BackgroundTransparency: 1,
			Text: () => {
				const id = detailNodeId();
				const state = id ? currentNodeStates.get(id) : undefined;
				return state && !state.purchased() && !state.canBuy() ? state.status() : "";
			},
			TextColor3: Color3.fromRGB(255, 110, 110),
			TextSize: 15,
			FontFace: UI_FONT,
			TextWrapped: true,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 55,
		}),
		[13]: create("UIScale")({ Scale: detailScale }),
	});

	const bottomClose = SimButton({
		name: "BackOrCloseUpgradeTree",
		text: () => selectedCategory() ? "BACK" : "CLOSE",
		size: UDim2.fromOffset(190, 54),
		position: new UDim2(0.5, 0, 1, -18),
		anchorPoint: new Vector2(0.5, 1),
		textSize: 25,
		color: Color3.fromRGB(170, 42, 48),
		gradient: new ColorSequence(Color3.fromRGB(245, 104, 104), Color3.fromRGB(142, 24, 31)),
		strokeColor: Color3.fromRGB(5, 5, 6),
		onClick: () => {
			if (selectedCategory()) {
				selectedCategory(undefined);
				selectedNodeId(undefined);
				hoveredNodeId(undefined);
				return;
			}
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
		spinners.clear();
		selectedNodeId(undefined);
		hoveredNodeId(undefined);

		if (!isOpen) return;

		currentNodes = category ? CATEGORY_UPGRADE_TREES[category] : MAIN_UPGRADE_TREE;
		const [destroyMap, map] = root(() => {
			const built = buildMap(
				currentNodes,
				open,
				spinners,
				(id) => selectedNodeId(id),
				(id) => hoveredNodeId(id),
				(id) => selectedCategory(id),
				() => selectedNodeId(),
				() => !draggedThisPress(),
				smoothZoom,
				smoothPanX,
				smoothPanY,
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
		canvasWidth = map.width;
		canvasHeight = map.height;
		const availableWidth = math.max(320, width - 80);
		const availableHeight = math.max(240, height - 150);
		const initialZoom = math.clamp(math.min(availableWidth / map.width, availableHeight / map.height), MIN_ZOOM, 1.2);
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
			const viewportCenter = viewport.AbsoluteSize.div(2);
			const canvasX = (localMouse.X - viewportCenter.X - panX()) / oldZoom;
			const canvasY = (localMouse.Y - viewportCenter.Y - panY()) / oldZoom;
			zoom(newZoom);
			panX(clampPan(localMouse.X - viewportCenter.X - canvasX * newZoom, newZoom, canvasWidth, viewport.AbsoluteSize.X));
			panY(clampPan(localMouse.Y - viewportCenter.Y - canvasY * newZoom, newZoom, canvasHeight, viewport.AbsoluteSize.Y));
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
						const viewportCenter = viewport.AbsoluteSize.div(2);
						const canvasX = (localMidpoint.X - viewportCenter.X - panX()) / oldZoom;
						const canvasY = (localMidpoint.Y - viewportCenter.Y - panY()) / oldZoom;
						panX(clampPan(localMidpoint.X - viewportCenter.X - canvasX * newZoom, newZoom, canvasWidth, viewport.AbsoluteSize.X));
						panY(clampPan(localMidpoint.Y - viewportCenter.Y - canvasY * newZoom, newZoom, canvasHeight, viewport.AbsoluteSize.Y));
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
		panX(clampPan(panX() + delta.X, zoom(), canvasWidth, viewport.AbsoluteSize.X));
		panY(clampPan(panY() + delta.Y, zoom(), canvasHeight, viewport.AbsoluteSize.Y));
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
		const viewportSize = Workspace.CurrentCamera?.ViewportSize ?? new Vector2(1280, 720);
		const scale = math.clamp(viewportSize.Y / 900, 0.78, 1.2);
		const panelWidth = 760 * scale;
		const panelHeight = 330 * scale;
		let x = pointer.X - panelWidth - 18 * scale;
		let y = pointer.Y - panelHeight - 18 * scale;
		if (UserInputService.TouchEnabled && !UserInputService.MouseEnabled) {
			x = (viewportSize.X - panelWidth) / 2;
			y = viewportSize.Y - panelHeight - 80 * scale;
		} else {
			x = math.clamp(x, 10, math.max(10, viewportSize.X - panelWidth - 10));
			y = math.clamp(y, 10, math.max(10, viewportSize.Y - panelHeight - 10));
		}
		detailPanel.Position = UDim2.fromOffset(x, y);
		detailScale(scale);
	});
	cleanup(() => infoFollow.Disconnect());

	const spinnerConnection = RunService.RenderStepped.Connect((dt) => {
		for (const gradient of spinners) {
			if (gradient.Parent) gradient.Rotation = (gradient.Rotation + dt * 90) % 360;
		}
	});
	cleanup(() => spinnerConnection.Disconnect());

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
