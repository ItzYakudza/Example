import { cleanup, create, effect, root, source, spring } from "@rbxts/vide";
import { RunService, TweenService, UserInputService } from "@rbxts/services";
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
import { getFeatureUnlock } from "shared/config/Progression";
import { Badge } from "client/ui/components/Badge";
import { ProgressBar } from "client/ui/components/ProgressBar";

const NODE_WIDTH = 184;
const NODE_HEIGHT = 210;
const CANVAS_PADDING = 72;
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

const HEX_STEP_X = 175;
const HEX_STEP_Y = 150;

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
	if (node.Type === "Category") return categoryUpgradeKey(node.Id as UpgradeCategoryId);
	if (node.Type === "Feature") return "Unlock_" + node.FeatureId;
	return node.UpgradeId!;
}

function nodeTitle(node: UpgradeTreeNode): string {
	if (node.Type === "Category") return getUpgradeCategory(node.Id)?.Name ?? node.Id;
	if (node.Type === "Feature") return getFeatureUnlock(node.FeatureId ?? "")?.Name ?? node.Id;
	const def = node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	if (!def) return node.Id;
	const nodeLevel = node.Level ?? 1;
	return string.upper(`${def.Name} ${toRomanNumeral(nodeLevel)}`);
}

function getNodeState(node: UpgradeTreeNode, active: () => boolean) {
	const def: UpgradeDef | undefined = node.Type === "Upgrade" && node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	const categoryDef = node.Type === "Category" ? getUpgradeCategory(node.Id) : undefined;
	const featureDef = node.Type === "Feature" ? getFeatureUnlock(node.FeatureId ?? "") : undefined;
	const nodeLevel = node.Level ?? 1;
	const tierTargets = def ? upgradeTierTargets(def.MaxLevel) : [];
	const targetLevel = def ? tierTargets[nodeLevel - 1] ?? node.TargetLevel ?? nodeLevel : 1;
	const previousTargetLevel = nodeLevel === 1 ? 0 : tierTargets[nodeLevel - 2] ?? targetLevel - 1;
	const tierCount = def ? upgradeTierCount(def.MaxLevel) : 1;
	const dataKey = nodeDataKey(node);
	const ownLevel = node.Type !== "Feature"
		? PlayerDataStore.pickFrom<number>(["Upgrades", dataKey], (data) => (data.Upgrades as Record<string, number | undefined>)[dataKey] ?? 0)
		: undefined;
	const ownFeatureUnlocked = node.Type === "Feature" && node.FeatureId
		? PlayerDataStore.pickFrom<boolean>(["Unlocks", node.FeatureId], (data) => data.Unlocks?.[node.FeatureId!] === true)
		: undefined;
	const parentNode = node.Parent ? getUpgradeNode(node.Parent) : undefined;
	const parentKey = parentNode && parentNode.Type !== "Feature" ? nodeDataKey(parentNode) : undefined;
	const parentLevel = parentKey
		? PlayerDataStore.pickFrom<number>(["Upgrades", parentKey], (data) => (data.Upgrades as Record<string, number | undefined>)[parentKey] ?? 0)
		: undefined;
	const parentFeatureUnlocked = parentNode?.Type === "Feature" && parentNode.FeatureId
		? PlayerDataStore.pickFrom<boolean>(["Unlocks", parentNode.FeatureId], (data) => data.Unlocks?.[parentNode.FeatureId!] === true)
		: undefined;
	const gems = PlayerDataStore.get<number>(["Gems"]);
	const upgrades = PlayerDataStore.get<UpgradeProgress>(["Upgrades"]);
	const level = () => node.Type === "Feature" ? (ownFeatureUnlocked?.() === true ? 1 : 0) : ownLevel?.() ?? 0;
	const availableCount = () => categoryDef ? countAffordableUpgradeNodes(upgrades() ?? {}, gems() ?? 0, node.Id as UpgradeCategoryId) : 0;
	const parentPurchased = () => {
		if (!parentNode) return true;
		if (parentNode.Type === "Feature") return parentFeatureUnlocked?.() === true;
		return (parentLevel?.() ?? 0) >= (parentNode.Type === "Category" ? 1 : (parentNode.TargetLevel ?? parentNode.Level ?? 1));
	};
	const purchased = () => categoryDef || featureDef ? level() > 0 : targetLevel <= level();
	const tierProgress = () => {
		if (!def) return level();
		let progress = 0;
		for (const target of tierTargets) if (level() >= target) progress++;
		return progress;
	};
	const visible = () => active() && (purchased() || parentPurchased());
	const cost = () => def ? upgradeTierCost(def, nodeLevel, previousTargetLevel) : featureDef?.Cost ?? categoryDef?.BaseCost ?? 0;
	const canBuy = () => {
		if (!visible() || !parentPurchased() || (gems() ?? 0) < cost()) return false;
		if (categoryDef || featureDef) return !purchased();
		return def !== undefined && !purchased() && level() >= previousTargetLevel && level() < targetLevel;
	};
	const actionText = () => {
		if (categoryDef || featureDef) return purchased() ? "OPEN MAP" : "UNLOCK";
		if (purchased()) return "";
		if (!parentPurchased()) return "LOCKED";
		return "PURCHASE";
	};
	const status = () => {
		if (purchased()) return categoryDef || featureDef ? "UNLOCKED" : "";
		if (!parentPurchased()) return "PREREQUISITE REQUIRED";
		if ((gems() ?? 0) < cost()) return "";
		return categoryDef || featureDef ? "READY TO UNLOCK" : "READY TO PURCHASE";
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
		if (featureDef) return featureDef.Description;
		if (!def) return "";
		return purchased() ? def.Describe(targetLevel) : def.Describe(level()) + "  →  " + def.Describe(targetLevel);
	};
	return { def, categoryDef, featureDef, nodeLevel, targetLevel, previousTargetLevel, tierCount, tierProgress, level, parentPurchased, purchased, visible, cost, canBuy, actionText, status, nodeStatus, statusColor, subtitle, gems, availableCount };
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
 appearDelay: number,
 selectNode: (id: string | undefined) => void,
 canSelect: () => boolean,
 selectedCategoryForNode: (id: UpgradeCategoryId) => void,
 spinners: UIGradient[],
 getSelectedNode: () => string | undefined,
 onAppearComplete: () => void,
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
 cleanup(() => { alive = false; });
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
  ClickPower: { icon: Assets.clickButton, top: Color3.fromRGB(190, 166, 94), bottom: Color3.fromRGB(105, 83, 43), glow: Color3.fromRGB(190, 166, 110) },
  AutoClicker: { icon: Assets.clock, top: Color3.fromRGB(105, 155, 175), bottom: Color3.fromRGB(48, 76, 96), glow: Color3.fromRGB(115, 165, 185) },
  GemBoost: { icon: Assets.gem, top: Color3.fromRGB(112, 160, 122), bottom: Color3.fromRGB(48, 88, 61), glow: Color3.fromRGB(120, 170, 130) },
  RebirthSlots: { icon: Assets.rebirth, top: Color3.fromRGB(145, 122, 164), bottom: Color3.fromRGB(76, 58, 98), glow: Color3.fromRGB(155, 132, 174) },
  CritChance: { icon: Assets.crit, top: Color3.fromRGB(170, 112, 112), bottom: Color3.fromRGB(96, 54, 60), glow: Color3.fromRGB(180, 122, 122) },
  CritPower: { icon: Assets.dice, top: Color3.fromRGB(170, 112, 112), bottom: Color3.fromRGB(96, 54, 60), glow: Color3.fromRGB(180, 122, 122) },
  ComboPower: { icon: Assets.hearth, top: Color3.fromRGB(145, 122, 164), bottom: Color3.fromRGB(76, 58, 98), glow: Color3.fromRGB(155, 132, 174) },
  ComboKeeper: { icon: Assets.clock, top: Color3.fromRGB(145, 122, 164), bottom: Color3.fromRGB(76, 58, 98), glow: Color3.fromRGB(155, 132, 174) },
  ComboSpeed: { icon: Assets.clickButton, top: Color3.fromRGB(145, 122, 164), bottom: Color3.fromRGB(76, 58, 98), glow: Color3.fromRGB(155, 132, 174) },
  GemFinder: { icon: Assets.gem, top: Color3.fromRGB(112, 160, 122), bottom: Color3.fromRGB(48, 88, 61), glow: Color3.fromRGB(120, 170, 130) },
 };
 const featurePalette: Record<string, { icon: string; top: Color3; bottom: Color3; glow: Color3 }> = {
  Click: { icon: Assets.clickButton, top: Color3.fromRGB(190, 166, 94), bottom: Color3.fromRGB(105, 83, 43), glow: Color3.fromRGB(190, 166, 110) },
  Rebirth: { icon: Assets.rebirth, top: Color3.fromRGB(145, 122, 164), bottom: Color3.fromRGB(76, 58, 98), glow: Color3.fromRGB(155, 132, 174) },
  Pets: { icon: Assets.hearth, top: Color3.fromRGB(150, 100, 220), bottom: Color3.fromRGB(76, 48, 120), glow: Color3.fromRGB(170, 120, 240) },
  Spin: { icon: Assets.dice, top: Color3.fromRGB(235, 90, 170), bottom: Color3.fromRGB(125, 45, 100), glow: Color3.fromRGB(245, 120, 190) },
  Daily: { icon: Assets.calendar, top: Color3.fromRGB(105, 155, 175), bottom: Color3.fromRGB(48, 76, 96), glow: Color3.fromRGB(115, 165, 185) },
  Codes: { icon: Assets.codes, top: Color3.fromRGB(112, 160, 122), bottom: Color3.fromRGB(48, 88, 61), glow: Color3.fromRGB(120, 170, 130) },
  Stats: { icon: Assets.stats, top: Color3.fromRGB(105, 155, 175), bottom: Color3.fromRGB(48, 76, 96), glow: Color3.fromRGB(115, 165, 185) },
  Shop: { icon: Assets.gem, top: Color3.fromRGB(112, 160, 122), bottom: Color3.fromRGB(48, 88, 61), glow: Color3.fromRGB(120, 170, 130) },
 };
 const categoryPalette: Record<string, { icon: string; top: Color3; bottom: Color3; glow: Color3 }> = {
  Precision: { icon: Assets.crit, top: Color3.fromRGB(170, 112, 112), bottom: Color3.fromRGB(96, 54, 60), glow: Color3.fromRGB(180, 122, 122) },
  Combo: { icon: Assets.hearth, top: Color3.fromRGB(145, 122, 164), bottom: Color3.fromRGB(76, 58, 98), glow: Color3.fromRGB(155, 132, 174) },
  Fortune: { icon: Assets.gem, top: Color3.fromRGB(112, 160, 122), bottom: Color3.fromRGB(48, 88, 61), glow: Color3.fromRGB(120, 170, 130) },
 };
 const colors = (node.Type === "Category" ? categoryPalette[node.Id] : node.Type === "Feature" ? featurePalette[node.FeatureId ?? ""] : palette[node.UpgradeId ?? ""]) ?? {
  icon: Assets.upgrades,
  top: Color3.fromRGB(150, 155, 175),
  bottom: Color3.fromRGB(55, 60, 85),
  glow: Color3.fromRGB(155, 165, 200),
 };
 const hexTop = () => state.purchased() ? Color3.fromRGB(160, 145, 105) : colors.top;
 const hexBottom = () => state.purchased() ? Color3.fromRGB(82, 72, 50) : colors.bottom;
 const nodeIcon = colors.icon;
 const ringSpin = create("UIGradient")({
  Name: "Spin",
  Rotation: 0,
  Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(255, 255, 255)),
 });
 spinners.push(ringSpin);


const selectButton = create("TextButton")({
   Name: "Select",
   Size: UDim2.fromOffset(168, 194),
   Position: new UDim2(0.5, 0, 0.5, 0),
   AnchorPoint: new Vector2(0.5, 0.5),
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
    } else if (node.Type === "Feature" && state.canBuy()) {
     UpgradeController.buy(node.Id);
    } else if (node.UpgradeId && node.Level && state.canBuy()) {
     UpgradeController.buy(node.Id);
    }
   },
   MouseEnter: () => { isHovered(true); buttonAnimation.hover(); },
   MouseLeave: () => { isHovered(false); buttonAnimation.idle(); },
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
  overlay.AddIconTextBlock("Cost", "", Assets.gem, { textSize: 22, textColor: Color3.fromRGB(245, 245, 245), iconSize: 28 });
  overlay.AddBlock("Requirement", "", { textSize: 14, textColor: Color3.fromRGB(190, 190, 190) });
  overlay.SetDynamicHolder("Progress", () =>
   node.Type === "Category" || node.Type === "Feature"
    ? (state.purchased() ? "UNLOCKED" : "LOCKED")
    : "TIER " + state.tierProgress() + " / " + state.tierCount,
  );
    overlay.SetDynamicHolder("Next", () => {
   
   if (node.Type === "Category") return state.categoryDef?.Description ?? "";
   if (node.Type === "Feature") return state.featureDef?.Description ?? "";
   return state.def?.Describe(state.targetLevel) ?? "";
  });
  overlay.SetDynamicHolder("Cost", () => state.cost() === 0 ? "FREE" : formatCompact(state.cost()));
  overlay.SetDynamicHolder("Requirement", () =>
   !state.purchased() && !state.canBuy() ? state.status() : "",
  );
 });
 cleanup(() => upgradeOverlay.Destroy());
 const availabilityBadge = Badge({
  name: "AvailableBadge",
  position: new UDim2(0.5, 73, 0, 48),
  anchorPoint: new Vector2(1, 0.5),
  visible: () => (node.Type === "Category" ? state.availableCount() > 0 : state.canBuy()) && appearScale() >= 0.995,
  text: () => node.Type === "Category"
   ? (state.availableCount() > 999 ? "999+" : tostring(state.availableCount()))
   : "!",
  textSize: 23,
  font: UI_FONT,
  zIndex: 15,
 });
 const nodeFrame = create("Frame")({
  Name: node.Id,
  Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
  AnchorPoint: new Vector2(0.5, 0.5),
  Position: () => UDim2.fromOffset(position.X + NODE_WIDTH / 2, position.Y + revealY() + NODE_HEIGHT / 2),
  BackgroundTransparency: 1,
  Visible: state.visible,
  ZIndex: 2,
  [0]: create("UIScale")({ Scale: appearScale }),
  [1]: create("ImageLabel")({
   Name: "HexGlow",
   Size: UDim2.fromOffset(238, 230),
   Position: new UDim2(0.5, 0, 0.5, 0),
   AnchorPoint: new Vector2(0.5, 0.5),
   BackgroundTransparency: 1,
   Image: HEX_GLOW,
   ImageColor3: () => isHovered() ? Color3.fromRGB(255, 255, 255) : colors.glow,
   ImageTransparency: () => isHovered() ? 0.05 : state.canBuy() ? 0.12 : state.purchased() ? 0.52 : 0.82,
   ScaleType: Enum.ScaleType.Fit,
   ZIndex: 1,
  }),
  [2]: create("ImageLabel")({
   Name: "HexFill",
   Size: UDim2.fromOffset(168, 194),
   Position: new UDim2(0.5, 0, 0.5, 0),
   AnchorPoint: new Vector2(0.5, 0.5),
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
   Size: UDim2.fromOffset(168, 194),
   Position: new UDim2(0.5, 0, 0.5, 0),
   AnchorPoint: new Vector2(0.5, 0.5),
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
   Size: UDim2.fromOffset(76, 76),
   Position: new UDim2(0.5, 0, 0, 78),
   AnchorPoint: new Vector2(0.5, 0.5),
   BackgroundTransparency: 1,
   Image: nodeIcon,
   ScaleType: Enum.ScaleType.Fit,
   ImageColor3: Color3.fromRGB(250, 250, 255),
   ZIndex: 6,
  }),
  [5]: create("TextLabel")({
   Name: "NodeLevel",
    Size: UDim2.fromOffset(144, 20),
     Position: new UDim2(0.5, 0, 0, 23),
     AnchorPoint: new Vector2(0.5, 0.5),
   BackgroundTransparency: 1,
   Text: "",
   TextColor3: () => state.canBuy() ? Color3.fromRGB(190, 210, 190) : state.purchased() ? Color3.fromRGB(195, 180, 140) : state.statusColor(),
   TextSize: 13,
     FontFace: UI_FONT,
     TextWrapped: false,
    TextXAlignment: Enum.TextXAlignment.Center,
    TextYAlignment: Enum.TextYAlignment.Center,
    ZIndex: 11,
    [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 1.5 }),
  }),
  [6]: create("TextLabel")({
   Name: "UpgradeName",
    Size: UDim2.fromOffset(150, 36),
     Position: new UDim2(0.5, 0, 0, 136),
     AnchorPoint: new Vector2(0.5, 0.5),
   BackgroundTransparency: 1,
   Text: nodeTitle(node),
   TextColor3: Color3.fromRGB(245, 245, 255),
   TextSize: 14,
     FontFace: UI_FONT,
     TextWrapped: true,
    TextXAlignment: Enum.TextXAlignment.Center,
    TextYAlignment: Enum.TextYAlignment.Center,
    ZIndex: 11,
    [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 1.5 }),
  }),
  [7]: Price({
   name: "UpgradePrice",
   zIndex: 12,
   position: new UDim2(0.5, 0, 0, 160),
   icon: Assets.gem,
   value: () => state.cost() === 0 ? 0 : formatCompact(state.cost()),
   height: 40,
   iconSize: 30,
   textSize: 22,
   color: Color3.fromRGB(195, 198, 205),
   visible: () => !state.purchased(),
  }),
  [8]: create("ImageLabel")({
   Name: "LockedShade",
   Size: UDim2.fromOffset(168, 194),
   Position: new UDim2(0.5, 0, 0.5, 0),
   AnchorPoint: new Vector2(0.5, 0.5),
   BackgroundTransparency: 1,
   Image: "rbxassetid://100236140403901",
   ImageColor3: Color3.fromRGB(8, 10, 18),
   ImageTransparency: () => state.parentPurchased() ? 1 : 0.42,
   ScaleType: Enum.ScaleType.Fit,
   ZIndex: 4,
  }),
  [9]: create("ImageLabel")({
   Name: "LockIcon",
   Size: UDim2.fromOffset(38, 38),
    Position: new UDim2(0.5, 0, 0, 101),
    AnchorPoint: new Vector2(0.5, 0.5),
   BackgroundTransparency: 1,
   Image: Assets.lock,
   ScaleType: Enum.ScaleType.Fit,
   ImageTransparency: () => state.parentPurchased() ? 1 : 0,
   ZIndex: 9,
  }),
  [10]: selectButton,
  [11]: availabilityBadge,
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
   floatingText.Text = node.Type === "Category" || node.Type === "Feature" ? "UNLOCKED!" : "-" + formatGrouped(state.cost());
   floatingText.TextColor3 = node.Type === "Category" || node.Type === "Feature" ? Color3.fromRGB(255, 226, 90) : Color3.fromRGB(255, 110, 110);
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
function MysteryNodeCard(position: Vector2, visible: () => boolean, appearDelay = 0) {
	const appearTarget = source(0);
	const [appearScale] = spring(appearTarget, 0.18, 0.7);
	const revealTarget = source(18);
	const [revealY] = spring(revealTarget, 0.18, 0.68);
	let alive = true;
	let wasVisible = false;
	let revealGeneration = 0;
	cleanup(() => { alive = false; });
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
		Position: () => UDim2.fromOffset(position.X + NODE_WIDTH / 2, position.Y + revealY() + NODE_HEIGHT / 2),
		BackgroundTransparency: 1,
		Visible: visible,
		ZIndex: 2,
		[0]: create("UIScale")({ Scale: appearScale }),
		[1]: create("ImageLabel")({
			Name: "MysteryFill",
			Size: UDim2.fromOffset(168, 194),
			Position: new UDim2(0.5, 0, 0.5, 0),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: HEX_FILL,
			ImageColor3: Color3.fromRGB(0, 0, 0),
			ScaleType: Enum.ScaleType.Fit,
			ZIndex: 2,
		}),
		[2]: create("ImageLabel")({
			Name: "MysteryFrame",
			Size: UDim2.fromOffset(168, 194),
			Position: new UDim2(0.5, 0, 0.5, 0),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: HEX_FRAME,
			ImageColor3: Color3.fromRGB(95, 95, 95),
			ScaleType: Enum.ScaleType.Fit,
			ZIndex: 3,
		}),
		[3]: create("TextLabel")({
			Name: "MysteryText",
			Size: UDim2.fromOffset(150, 76),
			Position: new UDim2(0.5, 0, 0.5, 0),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Text: "???",
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextSize: 46,
			FontFace: UI_FONT,
			TextXAlignment: Enum.TextXAlignment.Center,
			TextYAlignment: Enum.TextYAlignment.Center,
			ZIndex: 4,
			[0]: create("UIStroke")({ Color: Color3.fromRGB(0, 0, 0), Thickness: 2 }),
		}),
	});
}

function buildMap(
	nodes: readonly UpgradeTreeNode[],
	active: () => boolean,
	spinners: UIGradient[],
	selectNode: (id: string | undefined) => void,
	selectedCategoryForNode: (id: UpgradeCategoryId) => void,
	getSelectedNode: () => string | undefined,
	canSelect: () => boolean,
	hubTitle: string,
	onHubActivated: () => void,
	zoom: () => number,
	panX: () => number,
	panY: () => number,
) {
	const positions = calculateRadialPositions(nodes);
	const isMainMap = nodes === MAIN_UPGRADE_TREE;
	const hasHub = true;
	if (!isMainMap) positions.forEach((position, id) => positions.set(id, position.add(new Vector2(HEX_STEP_X, 0))));
	const terminalUpgradeNodes = nodes.filter((node) =>
		node.Type === "Upgrade" && !nodes.some((candidate) => candidate.Parent === node.Id),
	);
	for (const node of terminalUpgradeNodes) {
		const parent = node.Parent ? nodes.find((candidate) => candidate.Id === node.Parent) : undefined;
		const direction = parent ? new Vector2(node.X - parent.X, node.Y - parent.Y) : new Vector2(1, 0);
		const base = positions.get(node.Id) ?? Vector2.zero;
		const gridOffset = new Vector2(
			(direction.X + direction.Y * 0.5) * HEX_STEP_X,
			direction.Y * HEX_STEP_Y,
		);
		positions.set("Mystery_" + node.Id, base.add(gridOffset));
	}
	const metrics = measureRadialTree(positions, hasHub);
	const children: Record<number, Instance> = {
		[0]: create("UIScale")({ Scale: zoom }),
	};


	const nodeStates = new Map<string, ReturnType<typeof getNodeState>>();
	for (const node of nodes) nodeStates.set(node.Id, getNodeState(node, active));
	const mysteryVisible = new Map<string, () => boolean>();
	const revealMystery = new Map<string, () => void>();
	for (const node of terminalUpgradeNodes) {
		const shown = source(false);
		const terminalState = nodeStates.get(node.Id);
		// Keep the "coming soon" node visible for completed branches, including on rejoin.
		effect(() => {
			if (terminalState?.purchased()) shown(true);
		});
		mysteryVisible.set(node.Id, () => shown());
		revealMystery.set(node.Id, () => shown(true));
	}
	let totalTierCount = 0;
	for (const node of nodes) {
		if (node.Type === "Feature") totalTierCount++;
		else if (node.Type === "Upgrade" && node.Level === 1) totalTierCount += nodeStates.get(node.Id)?.tierCount ?? 0;
	}
	const totalTierProgress = () => {
		let total = 0;
		for (const node of nodes) {
			const state = nodeStates.get(node.Id);
			if (node.Type === "Feature") total += state?.level() ?? 0;
			else if (node.Type === "Upgrade" && node.Level === 1) total += state?.tierProgress() ?? 0;
		}
		return total;
	};
	const rootPosition = Vector2.zero;
	const visibleInRevealOrder = nodes.filter((node) => nodeStates.get(node.Id)?.visible() ?? false);
	visibleInRevealOrder.sort((a, b) => {
		const aDelta = (positions.get(a.Id) ?? Vector2.zero).sub(rootPosition);
		const bDelta = (positions.get(b.Id) ?? Vector2.zero).sub(rootPosition);
		if (math.abs(aDelta.Magnitude - bDelta.Magnitude) > 0.001) return aDelta.Magnitude < bDelta.Magnitude;
		const aAngle = (math.atan2(aDelta.Y, aDelta.X) + math.pi * 2) % (math.pi * 2);
		const bAngle = (math.atan2(bDelta.Y, bDelta.X) + math.pi * 2) % (math.pi * 2);
		return aAngle < bAngle;
	});
	const revealDelays = new Map<string, number>();
	visibleInRevealOrder.forEach((node, index) => revealDelays.set(node.Id, visibleInRevealOrder.size() <= 1 ? 0 : (index / (visibleInRevealOrder.size() - 1)) * 0.5));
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
				Size: UDim2.fromOffset(238, 230),
				Position: UDim2.fromOffset(-27, -10),
				BackgroundTransparency: 1,
				Image: HEX_GLOW,
				ImageColor3: Color3.fromRGB(160, 145, 105),
				ImageTransparency: 0.48,
				ZIndex: 5,
			}),
			[1]: create("ImageLabel")({
				Name: "Hex",
				Size: UDim2.fromOffset(168, 194),
				Position: UDim2.fromOffset(8, 8),
				BackgroundTransparency: 1,
				Image: HEX_FILL,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 6,
				[0]: create("UIGradient")({
					Rotation: 90,
					Color: new ColorSequence(Color3.fromRGB(160, 145, 105), Color3.fromRGB(82, 72, 50)),
				}),
			}),
			[2]: create("ImageLabel")({
				Name: "Ring",
				Size: UDim2.fromOffset(168, 194),
				Position: UDim2.fromOffset(8, 8),
				BackgroundTransparency: 1,
				Image: HEX_FRAME,
				ZIndex: 7,
				[0]: hubSpin,
			}),
			[3]: create("ImageLabel")({
				Name: "Icon",
				Size: UDim2.fromOffset(88, 88),
    Position: UDim2.fromOffset(48, 42),
				BackgroundTransparency: 1,
				Image: Assets.upgrades,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 8,
			}),
			[4]: create("TextLabel")({
				Name: "HubLevel",
				Size: UDim2.fromOffset(144, 22),
    Position: UDim2.fromOffset(20, 20),
				BackgroundTransparency: 1,
				Text: () => "LVL " + totalTierProgress() + " / " + totalTierCount,
				TextColor3: Color3.fromRGB(190, 175, 135),
				TextSize: 25,
    FontFace: UI_FONT,
    ZIndex: 11,
    [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 3 }),
			}),
			[5]: create("TextLabel")({
				Name: "HubName",
				Size: UDim2.fromOffset(144, 24),
    Position: UDim2.fromOffset(20, 132),
				BackgroundTransparency: 1,
				Text: hubTitle,
				TextColor3: Color3.fromRGB(255, 255, 255),
				TextSize: 16,
    FontFace: UI_FONT,
    ZIndex: 9,
    [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 1.5 }),
			}),
			[6]: ProgressBar({
				fraction: () => totalTierCount > 0 ? totalTierProgress() / totalTierCount : 0,
				top: () => Color3.fromRGB(205, 180, 125),
				bottom: () => Color3.fromRGB(145, 115, 65),
				size: UDim2.fromOffset(120, 8),
				position: UDim2.fromOffset(32, 164),
				zIndex: 10,
			}),
			[7]: create("TextButton")({
				Name: "HubBackButton",
				Size: UDim2.fromOffset(168, 194),
				Position: UDim2.fromOffset(8, 8),
				BackgroundTransparency: 1,
				Text: "",
				AutoButtonColor: false,
				Visible: !isMainMap,
				ZIndex: 12,
				Activated: onHubActivated,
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
			spinners,
			getSelectedNode,
			() => revealMystery.get(node.Id)?.(),
		);
		nodeIndex++;

		// Show the next unpurchased upgrade as a mystery until its prerequisite is bought.
		if ((node.Type === "Upgrade" || node.Type === "Feature") && node.Parent) {
			const parentState = nodeStates.get(node.Parent);
			children[nodeIndex++] = MysteryNodeCard(
				nodePosition,
				() => active() && !state.visible() && !state.purchased() && (parentState?.visible() ?? false) && !(parentState?.purchased() ?? false),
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
	const gemsSource = PlayerDataStore.getWhen<number>(open, ["Gems"]);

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
		[0]: create("UIScale")({ Scale: 0.68 }),
		[1]: CounterDisplay({
			name: "GemCounterDisplay",
			caption: "GEMS",
			icon: Assets.gem,
			value: () => formatCompact(gemsSource() ?? 0),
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

	const clickUnlocked = PlayerDataStore.get<boolean>(["Unlocks", "Click"]);
	const bottomClose = SimButton({
		name: "BackOrCloseUpgradeTree",
		text: () => selectedCategory() ? "BACK" : "CLOSE",
		size: UDim2.fromOffset(190, 54),
		position: new UDim2(0.5, 0, 1, -18),
		anchorPoint: new Vector2(0.5, 1),
		textSize: 25,
		visible: () => clickUnlocked() === true,
		color: Color3.fromRGB(255, 255, 255),
		gradient: Theme.gradients.red,
		strokeColor: Theme.colors.outline,
		onClick: () => {
			if (selectedCategory()) {
				selectedCategory(undefined);
				selectedNodeId(undefined);
				OverlayController.HideAll();
				return;
			}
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
		spinners.clear();
		selectedNodeId(undefined);

		if (!isOpen) return;

		const [destroyMap, map] = root(() => {
			const built = buildMap(
				category ? CATEGORY_UPGRADE_TREES[category] : MAIN_UPGRADE_TREE,
				open,
				spinners,
				(id) => selectedNodeId(id),
				(id) => selectedCategory(id),
				() => selectedNodeId(),
				() => !draggedThisPress(),
				category ? (getUpgradeCategory(category)?.Name ?? category) : "UPGRADE TREE",
				() => { selectedCategory(undefined); selectedNodeId(undefined); OverlayController.HideAll(); },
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
		// Every tree starts at the same native scale; users can still zoom manually.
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
				[2]: bottomClose,
		[3]: gemsCounter,
	});
}
