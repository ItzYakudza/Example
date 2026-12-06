import { create, source } from "@rbxts/vide";
import { UpgradeController } from "client/controllers/UpgradeController";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { getUpgrade, UpgradeDef, upgradeCost } from "shared/config/Upgrades";
import {
 CATEGORY_UPGRADE_TREES,
 categoryUpgradeKey,
 getUpgradeCategory,
 MAIN_UPGRADE_TREE,
 UpgradeCategoryId,
 UpgradeTreeNode,
} from "shared/config/UpgradeTree";
import { formatCompact, formatGrouped } from "shared/utils/FormatNumber";

const NODE_WIDTH = 250;
const NODE_HEIGHT = 190;

function TreeNode(
 node: UpgradeTreeNode,
 active: () => boolean,
 openCategory: (id: UpgradeCategoryId) => void,
) {
 const def: UpgradeDef | undefined = node.Type === "Upgrade" ? getUpgrade(node.Id) : undefined;
 const categoryDef = node.Type === "Category" ? getUpgradeCategory(node.Id) : undefined;
 const dataKey = categoryDef ? categoryUpgradeKey(categoryDef.Id) : node.Id;
 const ownLevel = PlayerDataStore.pickFrom<number>(
  ["Upgrades", dataKey],
  (data) => (data.Upgrades as Record<string, number | undefined>)[dataKey] ?? 0,
  active,
 );
 const parentLevel = node.Parent
  ? PlayerDataStore.pickFrom<number>(["Upgrades", node.Parent], (data) => data.Upgrades[node.Parent!] ?? 0, active)
  : undefined;
 const gems = PlayerDataStore.getWhen<number>(active, ["Gems"]);
 const rebirths = PlayerDataStore.getWhen<number>(active, ["Rebirths"]);

 const level = () => ownLevel() ?? 0;
 const parentPurchased = () => node.Parent === undefined || (parentLevel?.() ?? 0) >= 1;
 const visible = () => level() > 0 || parentPurchased();
 const purchasedCategory = () => categoryDef !== undefined && level() > 0;
 const lockedByRebirth = () => def !== undefined && (rebirths() ?? 0) < def.RequiredRebirths;
 const maxed = () => def !== undefined && level() >= def.MaxLevel;
 const cost = () => def ? upgradeCost(def, level()) : categoryDef?.BaseCost ?? 0;
 const canBuy = () => {
  if (!visible() || !parentPurchased() || (gems() ?? 0) < cost()) return false;
  if (categoryDef) return !purchasedCategory();
  return def !== undefined && !lockedByRebirth() && !maxed();
 };
 const title = def?.Name ?? categoryDef?.Name ?? node.Id;
 const subtitle = def
  ? () => lockedByRebirth()
   ? `Requires ${formatGrouped(def.RequiredRebirths)} rebirths`
   : level() === 0
    ? `${def.Describe(0)}  →  ${def.Describe(1)}`
    : `${def.Describe(level())}  →  ${def.Describe(math.min(level() + 1, def.MaxLevel))}`
  : () => categoryDef?.Description ?? "";
 const status = () => categoryDef
  ? purchasedCategory() ? "Owned" : "Unlocks a new map"
  : def?.MaxLevel === 1 && level() > 0
   ? "Owned"
   : `${level()} / ${def?.MaxLevel ?? 1}`;
 const buttonText = () => categoryDef
  ? purchasedCategory() ? "OPEN MAP" : !parentPurchased() ? "LOCKED" : "UNLOCK"
  : !parentPurchased() || lockedByRebirth() ? "LOCKED" : maxed() ? (def?.MaxLevel === 1 ? "OWNED" : "MAX") : "BUY";

 return create("Frame")({
  Name: node.Id,
  Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
  Position: UDim2.fromOffset(node.X, node.Y),
  BackgroundColor3: () => categoryDef
   ? purchasedCategory() ? Color3.fromRGB(35, 92, 82) : Color3.fromRGB(34, 48, 76)
   : maxed() ? Color3.fromRGB(62, 66, 75) : lockedByRebirth() || !parentPurchased() ? Color3.fromRGB(35, 37, 57) : Color3.fromRGB(34, 43, 76),
  BorderSizePixel: 0,
  Visible: visible,
  ZIndex: 2,

  [0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
  [1]: create("UIStroke")({
   Color: () => categoryDef && purchasedCategory()
    ? Color3.fromRGB(100, 235, 180)
    : maxed() ? Color3.fromRGB(160, 165, 180) : Color3.fromRGB(105, 135, 220),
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
   Size: new UDim2(0, 100, 0, 30),
   Position: new UDim2(1, -112, 0, 100),
   BackgroundTransparency: 1,
   Text: () => (maxed() || purchasedCategory() ? "" : formatCompact(cost())),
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
   disabled: () => categoryDef ? !purchasedCategory() && !canBuy() : !canBuy(),
   strokeColor: () => (maxed() ? Color3.fromRGB(105, 110, 130) : Color3.fromRGB(15, 40, 20)),
   onClick: () => {
    if (categoryDef) {
     if (purchasedCategory()) openCategory(categoryDef.Id);
     else UpgradeController.unlockCategory(categoryDef.Id);
    } else if (def) {
     UpgradeController.buy(def.Id);
    }
   },
  }),
 });
}

function Connector(parent: UpgradeTreeNode, child: UpgradeTreeNode, visible: () => boolean, key: string) {
 const x1 = parent.X + NODE_WIDTH / 2;
 const y1 = parent.Y + NODE_HEIGHT;
 const x2 = child.X + NODE_WIDTH / 2;
 const y2 = child.Y;
 const dx = x2 - x1;
 const dy = y2 - y1;
 const length = math.sqrt(dx * dx + dy * dy);
 const angle = math.deg(math.atan2(dy, dx));
 return create("Frame")({
  Name: `Connection_${key}`,
  Size: UDim2.fromOffset(length, 6),
  Position: UDim2.fromOffset((x1 + x2) / 2, (y1 + y2) / 2),
  AnchorPoint: new Vector2(0.5, 0.5),
  Rotation: angle,
  BackgroundColor3: Color3.fromRGB(90, 112, 165),
  BackgroundTransparency: 0.15,
  BorderSizePixel: 0,
  Visible: visible,
  ZIndex: 1,
 });
}

function buildMap(
 nodes: readonly UpgradeTreeNode[],
 open: () => boolean,
 openCategory: (id: UpgradeCategoryId) => void,
 mapVisible: () => boolean,
 name: string,
): Instance {
 const active = () => open() && mapVisible();
 const children: Record<number, Instance> = {};
 let index = 0;
 for (const node of nodes) {
  if (node.Parent) {
   const parent = nodes.find((candidate) => candidate.Id === node.Parent);
   if (parent) {
    const parentLevel = PlayerDataStore.pickFrom<number>(
     ["Upgrades", parent.Id],
     (data) => data.Upgrades[parent.Id] ?? 0,
     active,
    );
    const childLevel = PlayerDataStore.pickFrom<number>(
     ["Upgrades", node.Id],
     (data) => data.Upgrades[node.Id] ?? 0,
     active,
    );
    const visible = () => (parentLevel() ?? 0) > 0 || (childLevel() ?? 0) > 0;
    children[index++] = Connector(parent, node, visible, node.Id);
   }
  }
 }
 for (const node of nodes) children[index++] = TreeNode(node, active, openCategory);

 return create("ScrollingFrame")({
  Name: name,
  Size: UDim2.fromOffset(960, 580),
  BackgroundColor3: Color3.fromRGB(19, 22, 42),
  BackgroundTransparency: 0.15,
  BorderSizePixel: 0,
  ScrollBarThickness: 9,
  ScrollBarImageColor3: Color3.fromRGB(120, 135, 190),
  CanvasSize: UDim2.fromOffset(1600, 1250),
  ScrollingDirection: Enum.ScrollingDirection.XY,
  ScrollingEnabled: true,
  Visible: mapVisible,
  ...children,
  [1000]: create("UICorner")({ CornerRadius: new UDim(0, 14) }),
 });
}

export function UpgradesPanel() {
 const open = UiStore.isOpen("upgrades");
 const selectedCategory = source<UpgradeCategoryId | undefined>(undefined);
 const openCategory = (id: UpgradeCategoryId) => selectedCategory(id);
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

 const mainMap = buildMap(MAIN_UPGRADE_TREE, open, openCategory, () => selectedCategory() === undefined, "MainTree");
 const precisionMap = buildMap(CATEGORY_UPGRADE_TREES.Precision, open, openCategory, () => selectedCategory() === "Precision", "PrecisionTree");
 const comboMap = buildMap(CATEGORY_UPGRADE_TREES.Combo, open, openCategory, () => selectedCategory() === "Combo", "ComboTree");
 const fortuneMap = buildMap(CATEGORY_UPGRADE_TREES.Fortune, open, openCategory, () => selectedCategory() === "Fortune", "FortuneTree");

 return Window({
  name: "UpgradesPanel",
  title: "UPGRADE TREE",
  size: UDim2.fromOffset(1040, 760),
  visible: open,
  onClose: () => {
   selectedCategory(undefined);
   UiStore.close();
  },
  children: [
   header,
   create("Frame")({
    Name: "MapHost",
    LayoutOrder: 2,
    Size: UDim2.fromOffset(960, 580),
    BackgroundTransparency: 1,
    [0]: mainMap,
    [1]: precisionMap,
    [2]: comboMap,
    [3]: fortuneMap,
   }),
  ],
 });
}
