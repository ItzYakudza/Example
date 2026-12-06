import { PlayerData } from "shared/data/PlayerData";
import { UPGRADES, getUpgradeLevel, UpgradeId } from "shared/config/Upgrades";

export type UpgradeCategoryId = "Precision" | "Combo" | "Fortune";

export interface UpgradeCategoryDef {
 Id: UpgradeCategoryId;
 Name: string;
 Description: string;
 Parent: string;
 BaseCost: number;
}

export interface UpgradeTreeNode {
 Type: "Upgrade" | "Category";
 /** Unique node ID. Upgrade nodes use <UpgradeId>_<RomanLevel>. */
 Id: string;
 UpgradeId?: UpgradeId;
 Level?: number;
 Parent?: string;
 X: number;
 Y: number;
}

export interface UpgradeNodeLocation {
 Node: UpgradeTreeNode;
 Category?: UpgradeCategoryId;
}

export function toRomanNumeral(value: number): string {
 if (!Number.isInteger(value) || value <= 0 || value > 3999) return tostring(value);
 const values = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1];
 const symbols = ["M", "CM", "D", "CD", "C", "XC", "L", "XL", "X", "IX", "V", "IV", "I"];
 let remaining = value;
 let result = "";
 for (let i = 0; i < values.size(); i++) {
  while (remaining >= values[i]) {
   result += symbols[i];
   remaining -= values[i];
  }
 }
 return result;
}

function upgradeNodeId(id: UpgradeId, level: number): string {
 return `${id}_${toRomanNumeral(level)}`;
}

function upgradeChain(
 id: UpgradeId,
 x: number,
 y: number,
 parent?: string,
 direction: "Vertical" | "Horizontal" = "Vertical",
): UpgradeTreeNode[] {
 const def = UPGRADES.find((upgrade) => upgrade.Id === id);
 if (!def) return [];
 const nodes: UpgradeTreeNode[] = [];
 for (let level = 1; level <= def.MaxLevel; level++) {
  nodes.push({
   Type: "Upgrade",
   Id: upgradeNodeId(id, level),
   UpgradeId: id,
   Level: level,
   Parent: level === 1 ? parent : upgradeNodeId(id, level - 1),
   X: direction === "Vertical" ? x : x + (level - 1) * 310,
   Y: direction === "Vertical" ? y + (level - 1) * 250 : y,
  });
 }
 return nodes;
}

export const UPGRADE_CATEGORIES: readonly UpgradeCategoryDef[] = [
 { Id: "Precision", Name: "PRECISION", Description: "Critical hit upgrades", Parent: "ClickPower_I", BaseCost: 100 },
 { Id: "Combo", Name: "COMBO", Description: "Build and maintain powerful combos", Parent: "AutoClicker_I", BaseCost: 250 },
 { Id: "Fortune", Name: "FORTUNE", Description: "Find extra gems while clicking", Parent: "GemBoost_I", BaseCost: 500 },
];

function categoryNode(id: UpgradeCategoryId, x: number, y: number): UpgradeTreeNode {
 return { Type: "Category", Id: id, Parent: getUpgradeCategory(id)!.Parent, X: x, Y: y };
}

export const MAIN_UPGRADE_TREE: readonly UpgradeTreeNode[] = [
 ...upgradeChain("ClickPower", 950, 80),
 ...upgradeChain("AutoClicker", 250, 80, "ClickPower_I"),
 ...upgradeChain("GemBoost", 1650, 80, "ClickPower_I"),
 ...upgradeChain("RebirthSlots", 600, 650, "AutoClicker_I"),
 categoryNode("Precision", 1300, 350),
 categoryNode("Combo", 600, 350),
 categoryNode("Fortune", 2000, 350),
];

export const CATEGORY_UPGRADE_TREES: Record<UpgradeCategoryId, readonly UpgradeTreeNode[]> = {
 Precision: [
  ...upgradeChain("CritChance", 650, 100),
  ...upgradeChain("CritPower", 1070, 440, "CritChance_I"),
 ],
 Combo: [
  ...upgradeChain("ComboPower", 650, 100),
  ...upgradeChain("ComboKeeper", 230, 440, "ComboPower_I"),
  ...upgradeChain("ComboSpeed", 1070, 440, "ComboPower_I"),
 ],
 Fortune: [
  ...upgradeChain("GemFinder", 650, 100),
 ],
};

export function getUpgradeCategory(id: string): UpgradeCategoryDef | undefined {
 for (const category of UPGRADE_CATEGORIES) if (category.Id === id) return category;
 return undefined;
}

export function isUpgradeCategoryId(id: string): id is UpgradeCategoryId {
 return getUpgradeCategory(id) !== undefined;
}

export function categoryUpgradeKey(id: UpgradeCategoryId): string {
 return `Category_${id}`;
}

export function getUpgradeNode(id: string): UpgradeTreeNode | undefined {
 for (const node of MAIN_UPGRADE_TREE) if (node.Id === id) return node;
 for (const category of UPGRADE_CATEGORIES) {
  for (const node of CATEGORY_UPGRADE_TREES[category.Id]) if (node.Id === id) return node;
 }
 return undefined;
}

export function getUpgradeNodeLocation(id: string): UpgradeNodeLocation | undefined {
 for (const node of MAIN_UPGRADE_TREE) if (node.Id === id) return { Node: node };
 for (const category of UPGRADE_CATEGORIES) {
  for (const node of CATEGORY_UPGRADE_TREES[category.Id]) {
   if (node.Id === id) return { Node: node, Category: category.Id };
  }
 }
 return undefined;
}

export function isCategoryPurchased(data: PlayerData, id: UpgradeCategoryId): boolean {
 return ((data.Upgrades as Record<string, number | undefined>)[categoryUpgradeKey(id)] ?? 0) > 0;
}

export function isUpgradeNodePurchased(data: PlayerData, node: UpgradeTreeNode): boolean {
 if (node.Type === "Category") return isCategoryPurchased(data, node.Id as UpgradeCategoryId);
 if (!node.UpgradeId || !node.Level) return false;
 return getUpgradeLevel(data, node.UpgradeId) >= node.Level;
}

export function canAccessUpgradeNode(data: PlayerData, id: string): boolean {
 const location = getUpgradeNodeLocation(id);
 if (!location) return false;
 const node = location.Node;
 if (location.Category && !isCategoryPurchased(data, location.Category)) return false;
 if (node.Type === "Category") {
  const parent = getUpgradeNode(node.Parent!);
  return parent !== undefined && isUpgradeNodePurchased(data, parent);
 }
 if (!node.UpgradeId || !node.Level) return false;
 if (node.Parent) {
  const parent = getUpgradeNode(node.Parent);
  if (!parent || !isUpgradeNodePurchased(data, parent)) return false;
 }
 return getUpgradeLevel(data, node.UpgradeId) === node.Level - 1;
}
