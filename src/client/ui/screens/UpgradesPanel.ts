import { cleanup, create, effect, root, source } from "@rbxts/vide";
import { Players, TweenService, Workspace } from "@rbxts/services";
import { startUpgradeCamera, stopUpgradeCamera } from "client/controllers/UpgradeCameraController";
import { UpgradeController } from "client/controllers/UpgradeController";
import { SimButton } from "client/ui/components/SimButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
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

const NODE_WIDTH = 250;
const NODE_HEIGHT = 190;

function cameraSettings(nodes: readonly UpgradeTreeNode[]): { center: Vector3; distance: number } {
 const firstNode = nodes.find((node) => !node.Parent) ?? nodes[0];
 if (!firstNode) return { center: Vector3.zero, distance: 850 };
 return {
  center: new Vector3(firstNode.X + NODE_WIDTH / 2, -(firstNode.Y + NODE_HEIGHT / 2), 0),
  distance: 850,
 };
}

function nodeDataKey(node: UpgradeTreeNode): string {
 return node.Type === "Category" ? categoryUpgradeKey(node.Id as UpgradeCategoryId) : node.UpgradeId!;
}

function TreeNode(
 node: UpgradeTreeNode,
 active: () => boolean,
 openCategory: (id: UpgradeCategoryId) => void,
 anchor: BasePart,
) {
 const def: UpgradeDef | undefined = node.Type === "Upgrade" && node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
 const categoryDef = node.Type === "Category" ? getUpgradeCategory(node.Id) : undefined;
 const nodeLevel = node.Level ?? 1;
 const dataKey = nodeDataKey(node);
 const ownLevel = PlayerDataStore.pickFrom<number>(
  ["Upgrades", dataKey],
  (data) => (data.Upgrades as Record<string, number | undefined>)[dataKey] ?? 0,
  active,
 );
 const parentNode = node.Parent ? getUpgradeNode(node.Parent) : undefined;
 const parentKey = parentNode ? nodeDataKey(parentNode) : undefined;
 const parentLevel = parentKey
  ? PlayerDataStore.pickFrom<number>(
    ["Upgrades", parentKey],
    (data) => (data.Upgrades as Record<string, number | undefined>)[parentKey] ?? 0,
    active,
   )
  : undefined;
 const gems = PlayerDataStore.getWhen<number>(active, ["Gems"]);
 const rebirths = PlayerDataStore.getWhen<number>(active, ["Rebirths"]);

 const level = () => ownLevel() ?? 0;
 const parentPurchased = () => !parentNode || (parentLevel?.() ?? 0) >= (parentNode.Type === "Category" ? 1 : parentNode.Level ?? 1);
 const purchased = () => categoryDef ? level() > 0 : (nodeLevel) <= level();
 const visible = () => purchased() || parentPurchased();
 const lockedByRebirth = () => def !== undefined && (rebirths() ?? 0) < def.RequiredRebirths;
 const cost = () => def ? upgradeCost(def, (nodeLevel) - 1) : categoryDef?.BaseCost ?? 0;
 const canBuy = () => {
  if (!visible() || !parentPurchased() || (gems() ?? 0) < cost()) return false;
  if (categoryDef) return !purchased();
  return def !== undefined && !purchased() && level() === (nodeLevel) - 1 && !lockedByRebirth();
 };
 const title = categoryDef?.Name ?? (def ? `${def.Name} ${toRomanNumeral(nodeLevel)}` : node.Id);
 const subtitle = def
  ? () => lockedByRebirth()
   ? `Requires ${formatGrouped(def.RequiredRebirths)} rebirths`
   : purchased()
    ? def.Describe(nodeLevel)
    : `${def.Describe(nodeLevel - 1)}  →  ${def.Describe(nodeLevel)}`
  : () => categoryDef?.Description ?? "";
 const status = () => categoryDef
  ? purchased() ? "Owned" : "Unlocks a new map"
  : purchased() ? "Owned" : "Available";
 const buttonText = () => categoryDef
  ? purchased() ? "OPEN MAP" : !parentPurchased() ? "LOCKED" : "UNLOCK"
  : purchased() ? "OWNED" : !parentPurchased() || lockedByRebirth() ? "LOCKED" : "BUY";

 let hasEntered = false;
 effect(() => {
  const isVisible = visible();
  if (!isVisible) {
   hasEntered = false;
   return;
  }
  if (hasEntered) return;
  hasEntered = true;
  if (!parentNode) return;

  const destination = anchor.CFrame;
  anchor.CFrame = new CFrame(
   parentNode.X + NODE_WIDTH / 2,
   -(parentNode.Y + NODE_HEIGHT / 2),
   0,
  );

  const tween = TweenService.Create(
   anchor,
   new TweenInfo(0.22, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
   { CFrame: destination },
  );
  tween.Play();
  cleanup(() => tween.Cancel());
 });

 return create("Frame")({
  Name: node.Id,
  Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
  Position: UDim2.fromOffset(0, 0),
  BackgroundColor3: () => categoryDef
   ? purchased() ? Color3.fromRGB(35, 92, 82) : Color3.fromRGB(34, 48, 76)
   : purchased() ? Color3.fromRGB(62, 66, 75) : lockedByRebirth() || !parentPurchased() ? Color3.fromRGB(35, 37, 57) : Color3.fromRGB(34, 43, 76),
  BorderSizePixel: 0,
  Visible: visible,
  ZIndex: 2,

  [0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
  [1]: create("UIStroke")({
   Color: () => categoryDef && purchased()
    ? Color3.fromRGB(100, 235, 180)
    : purchased() ? Color3.fromRGB(160, 165, 180) : Color3.fromRGB(105, 135, 220),
   Thickness: 3,
  }),
  [2]: create("TextLabel")({
   Name: "Title",
   Size: new UDim2(1, -24, 0, 34),
   Position: UDim2.fromOffset(12, 10),
   BackgroundTransparency: 1,
   Text: title,
   TextColor3: Color3.fromRGB(255, 255, 255),
   TextSize: 24,
   FontFace: Theme.fonts.display,
   TextTruncate: Enum.TextTruncate.AtEnd,
   ZIndex: 3,
  }),
  [3]: create("TextLabel")({
   Name: "Description",
   Size: new UDim2(1, -24, 0, 54),
   Position: UDim2.fromOffset(12, 48),
   BackgroundTransparency: 1,
   Text: subtitle,
   TextColor3: Color3.fromRGB(218, 224, 245),
   TextSize: 15,
   FontFace: Theme.fonts.bold,
   TextWrapped: true,
   TextYAlignment: Enum.TextYAlignment.Top,
   ZIndex: 3,
  }),
  [4]: create("TextLabel")({
   Name: "Progress",
   Size: new UDim2(1, -24, 0, 24),
   Position: UDim2.fromOffset(12, 104),
   BackgroundTransparency: 1,
   Text: status,
   TextColor3: Color3.fromRGB(175, 220, 255),
   TextSize: 18,
   FontFace: Theme.fonts.bold,
   TextXAlignment: Enum.TextXAlignment.Left,
   ZIndex: 3,
  }),
  [5]: create("TextLabel")({
   Name: "Cost",
   Size: UDim2.fromOffset(100, 30),
   Position: new UDim2(1, -112, 0, 100),
   BackgroundTransparency: 1,
   Text: () => (purchased() ? "" : formatCompact(cost())),
   TextColor3: Color3.fromRGB(130, 240, 255),
   TextSize: 22,
   FontFace: Theme.fonts.display,
   TextXAlignment: Enum.TextXAlignment.Right,
   ZIndex: 3,
  }),
  [6]: SimButton({
   name: "Action",
   text: buttonText,
   size: UDim2.fromOffset(220, 48),
   position: new UDim2(0.5, 0, 1, -12),
   anchorPoint: new Vector2(0.5, 1),
   textSize: 23,
   disabled: () => categoryDef ? !purchased() && !canBuy() : !canBuy(),
   strokeColor: () => (purchased() ? Color3.fromRGB(105, 110, 130) : Color3.fromRGB(15, 40, 20)),
   onClick: () => {
    if (categoryDef) {
     if (purchased()) openCategory(categoryDef.Id);
     else UpgradeController.unlockCategory(categoryDef.Id);
    } else if (def) {
     UpgradeController.buy(`${def.Name} ${toRomanNumeral(nodeLevel)}`);
    }
   },
  }),
 });
}

function Connector(
 parent: UpgradeTreeNode,
 child: UpgradeTreeNode,
 active: () => boolean,
 folder: Folder,
 key: string,
) {
 const x1 = parent.X + NODE_WIDTH / 2;
 const y1 = -(parent.Y + NODE_HEIGHT / 2);
 const x2 = child.X + NODE_WIDTH / 2;
 const y2 = -(child.Y + NODE_HEIGHT / 2);
 const dx = x2 - x1;
 const dy = y2 - y1;
 const length = math.sqrt(dx * dx + dy * dy);
 const angle = math.atan2(dy, dx);
 const parentKey = nodeDataKey(parent);
 const parentLevel = PlayerDataStore.pickFrom<number>(
  ["Upgrades", parentKey],
  (data) => (data.Upgrades as Record<string, number | undefined>)[parentKey] ?? 0,
  active,
 );
 const childKey = nodeDataKey(child);
 const childLevel = PlayerDataStore.pickFrom<number>(
  ["Upgrades", childKey],
  (data) => (data.Upgrades as Record<string, number | undefined>)[childKey] ?? 0,
  active,
 );
 const visible = () =>
  (parentLevel() ?? 0) >= (parent.Type === "Category" ? 1 : parent.Level ?? 1) ||
  (childLevel() ?? 0) >= (child.Type === "Category" ? 1 : child.Level ?? 1);

 return create("Part")({
  Name: `Connection_${key}`,
  Anchored: true,
  CanCollide: false,
  CanTouch: false,
  CanQuery: false,
  CastShadow: false,
  Size: new Vector3(length, 6, 0.5),
  CFrame: new CFrame((x1 + x2) / 2, (y1 + y2) / 2, 1).mul(CFrame.Angles(0, 0, angle)),
  Material: Enum.Material.Neon,
  Color: Color3.fromRGB(90, 112, 165),
  Transparency: () => active() && visible() ? 0.12 : 1,
  Parent: folder,
 });
}

function buildMap(
 nodes: readonly UpgradeTreeNode[],
 openCategory: (id: UpgradeCategoryId) => void,
 worldRoot: Folder,
 playerGui: PlayerGui,
 name: string,
) {
 const active = () => true;
 const folder = new Instance("Folder");
 folder.Name = name;
 folder.Parent = worldRoot;

 let minX = math.huge;
 let minY = math.huge;
 let maxX = -math.huge;
 let maxY = -math.huge;
 for (const node of nodes) {
  minX = math.min(minX, node.X);
  minY = math.min(minY, node.Y);
  maxX = math.max(maxX, node.X + NODE_WIDTH);
  maxY = math.max(maxY, node.Y + NODE_HEIGHT);
 }

 const backgroundPadding = 2400;
 const backgroundWidth = math.max(1000, maxX - minX + backgroundPadding * 2);
 const backgroundHeight = math.max(1000, maxY - minY + backgroundPadding * 2);
 const background = create("Part")({
  Name: "DarkBackground",
  Anchored: true,
  CanCollide: false,
  CanTouch: false,
  CanQuery: false,
  CastShadow: false,
  Size: new Vector3(backgroundWidth, backgroundHeight, 1),
  CFrame: new CFrame(
   (minX + maxX) / 2,
   -((minY + maxY) / 2),
   8,
  ),
  Material: Enum.Material.Neon,
  Color: Color3.fromRGB(18, 20, 28),
  Transparency: () => active() ? 0.08 : 1,
  Parent: folder,
 });

 for (const node of nodes) {
  if (node.Parent) {
   const parent = nodes.find((candidate) => candidate.Id === node.Parent);
   if (parent) Connector(parent, node, active, folder, node.Id);
  }
 }

 for (const node of nodes) {
  const part = create("Part")({
   Name: `UpgradeAnchor_${node.Id}`,
   Anchored: true,
   CanCollide: false,
   CanTouch: false,
   CanQuery: active,
   CastShadow: false,
   Transparency: 1,
   Size: new Vector3(NODE_WIDTH, NODE_HEIGHT, 1),
   CFrame: new CFrame(node.X + NODE_WIDTH / 2, -(node.Y + NODE_HEIGHT / 2), 0),
   Parent: folder,
  });

  const surfaceGui = create("SurfaceGui")({
   Name: `UpgradeSurface_${node.Id}`,
   Adornee: part,
   Parent: playerGui,
   Face: Enum.NormalId.Front,
   SizingMode: Enum.SurfaceGuiSizingMode.PixelsPerStud,
   PixelsPerStud: 1,
   CanvasSize: new Vector2(NODE_WIDTH, NODE_HEIGHT),
   MaxDistance: 100000,
   LightInfluence: 0,
   AlwaysOnTop: true,
   Active: true,
   Enabled: active,
   ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
   [0]: TreeNode(node, active, openCategory, part),
  });
  cleanup(() => surfaceGui.Destroy());
 }
}

export function UpgradesPanel() {
 const open = UiStore.isOpen("upgrades");
 const selectedCategory = source<UpgradeCategoryId | undefined>(undefined);
 const previousTree = Workspace.FindFirstChild("ClientUpgradeTree");
 if (previousTree) previousTree.Destroy();

 const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
 for (const child of playerGui.GetChildren()) {
  if (child.IsA("SurfaceGui") && string.sub(child.Name, 1, 15) === "UpgradeSurface_") child.Destroy();
 }

 const openCategory = (id: UpgradeCategoryId) => selectedCategory(id);
 let disposeMap: (() => void) | undefined;

 effect(() => {
  const isOpen = open();
  const category = selectedCategory();

  disposeMap?.();
  disposeMap = undefined;

  if (!isOpen) {
   stopUpgradeCamera();
   return;
  }

  const nodes = category ? CATEGORY_UPGRADE_TREES[category] : MAIN_UPGRADE_TREE;
  const settings = cameraSettings(nodes);
  const mapName = category ? `${category}Tree` : "MainTree";

  const [destroyMap] = root(() => {
   const worldTree = new Instance("Folder");
   worldTree.Name = "ClientUpgradeTree";
   worldTree.Parent = Workspace;
   cleanup(() => worldTree.Destroy());

   buildMap(nodes, openCategory, worldTree, playerGui, mapName);
  });
  disposeMap = destroyMap;

  startUpgradeCamera(settings.center, settings.distance);
 });

 cleanup(() => {
  disposeMap?.();
  disposeMap = undefined;
  stopUpgradeCamera();
 });

 const header = create("Frame")({
  Name: "TreeHeader",
  LayoutOrder: 1,
  Size: UDim2.fromOffset(960, 48),
  BackgroundTransparency: 1,
  [0]: create("TextLabel")({
   Name: "MapTitle",
   Size: new UDim2(1, -190, 1, 0),
   BackgroundTransparency: 1,
   Text: () => {
    const id = selectedCategory();
    return id ? getUpgradeCategory(id)?.Name ?? "CATEGORY" : "MAIN UPGRADE TREE";
   },
   TextColor3: Color3.fromRGB(255, 255, 255),
   TextSize: 28,
   FontFace: Theme.fonts.display,
   TextXAlignment: Enum.TextXAlignment.Left,
  }),
  [1]: SimButton({
   name: "BackToMain",
   text: "BACK",
   size: UDim2.fromOffset(150, 44),
   position: new UDim2(1, 0, 0.5, 0),
   anchorPoint: new Vector2(1, 0.5),
   textSize: 22,
   visible: () => selectedCategory() !== undefined,
   onClick: () => selectedCategory(undefined),
  }),
 });

 const close = () => {
  selectedCategory(undefined);
  stopUpgradeCamera();
  UiStore.close();
 };

 header.Position = new UDim2(0.5, 0, 0, 145);
 header.AnchorPoint = new Vector2(0.5, 0);

 return create("Frame")({
  Name: "UpgradesPanel",
  Size: UDim2.fromScale(1, 1),
  BackgroundTransparency: 1,
  Visible: open,
  ZIndex: 20,
  [0]: header,
  [1]: SimButton({
   name: "CloseUpgradeTree",
   text: "CLOSE",
   size: UDim2.fromOffset(220, 58),
   position: new UDim2(0.5, 0, 1, -28),
   anchorPoint: new Vector2(0.5, 1),
   textSize: 26,
   color: Color3.fromRGB(205, 65, 65),
   strokeColor: Color3.fromRGB(75, 25, 25),
   onClick: close,
  }),
 });
}
