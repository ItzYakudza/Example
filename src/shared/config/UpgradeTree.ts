import { PlayerData } from "shared/data/PlayerData";
import { getUpgradeLevel, UpgradeId } from "shared/config/Upgrades";

export type UpgradeCategoryId = "Precision" | "Combo" | "Fortune";

export interface UpgradeCategoryDef {
 Id: UpgradeCategoryId;
 Name: string;
 Description: string;
 Parent: UpgradeId;
 BaseCost: number;
}

export interface UpgradeTreeNode {
 Type: "Upgrade" | "Category";
 Id: string;
 Parent?: string;
 X: number;
 Y: number;
}

export interface UpgradeNodeLocation {
 Node: UpgradeTreeNode;
 Category?: UpgradeCategoryId;
}

export const UPGRADE_CATEGORIES: readonly UpgradeCategoryDef[] = [
 { Id: "Precision", Name: "PRECISION", Description: "Critical hit upgrades", Parent: "ClickPower", BaseCost: 100 },
 { Id: "Combo", Name: "COMBO", Description: "Build and maintain powerful combos", Parent: "AutoClicker", BaseCost: 250 },
 { Id: "Fortune", Name: "FORTUNE", Description: "Find extra gems while clicking", Parent: "GemBoost", BaseCost: 500 },
];

export const MAIN_UPGRADE_TREE: readonly UpgradeTreeNode[] = [
 { Type: "Upgrade", Id: "ClickPower", X: 650, Y: 80 },
 { Type: "Upgrade", Id: "AutoClicker", Parent: "ClickPower", X: 230, Y: 360 },
 { Type: "Upgrade", Id: "GemBoost", Parent: "ClickPower", X: 1070, Y: 360 },
 { Type: "Category", Id: "Precision", Parent: "ClickPower", X: 650, Y: 360 },
 { Type: "Upgrade", Id: "RebirthSlots", Parent: "AutoClicker", X: 230, Y: 650 },
 { Type: "Category", Id: "Combo", Parent: "AutoClicker", X: 230, Y: 940 },
 { Type: "Category", Id: "Fortune", Parent: "GemBoost", X: 1070, Y: 650 },
];

export const CATEGORY_UPGRADE_TREES: Record<UpgradeCategoryId, readonly UpgradeTreeNode[]> = {
 Precision: [
  { Type: "Upgrade", Id: "CritChance", X: 650, Y: 100 },
  { Type: "Upgrade", Id: "CritPower", Parent: "CritChance", X: 650, Y: 440 },
 ],
 Combo: [
  { Type: "Upgrade", Id: "ComboPower", X: 650, Y: 100 },
  { Type: "Upgrade", Id: "ComboKeeper", Parent: "ComboPower", X: 230, Y: 440 },
  { Type: "Upgrade", Id: "ComboSpeed", Parent: "ComboPower", X: 1070, Y: 440 },
 ],
 Fortune: [
  { Type: "Upgrade", Id: "GemFinder", X: 650, Y: 100 },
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

export function isCategoryPurchased(data: PlayerData, id: UpgradeCategoryId): boolean {
 return ((data.Upgrades as Record<string, number | undefined>)[categoryUpgradeKey(id)] ?? 0) > 0;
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

/** Tree progression unlocks a child after the parent has at least one purchased level. */
export function canAccessUpgrade(data: PlayerData, id: string): boolean {
 const location = getUpgradeNodeLocation(id);
 if (!location) return false;
 if (location.Category && !isCategoryPurchased(data, location.Category)) return false;
 const parent = location.Node.Parent;
 if (parent && getUpgradeLevel(data, parent as UpgradeId) < 1) return false;
 return true;
}
