import { FeatureId, PlayerData } from "shared/data/PlayerData";
import { FEATURE_UNLOCKS, getFeatureUnlock, isFeatureUnlocked } from "shared/config/Progression";
import { UPGRADES, getUpgrade, getUpgradeLevel, upgradeCost, UpgradeId } from "shared/config/Upgrades";

export type UpgradeCategoryId = "Precision" | "Combo" | "Fortune";

export interface UpgradeCategoryDef {
 Id: UpgradeCategoryId;
 Name: string;
 Description: string;
 Parent: string;
 BaseCost: number;
}

export interface UpgradeTreeNode {
 Type: "Upgrade" | "Category" | "Feature";
 /** Unique node ID. Upgrade nodes use <UpgradeId>_<RomanLevel>. */
 Id: string;
 UpgradeId?: UpgradeId;
 FeatureId?: FeatureId;
 Level?: number;
 /** Actual legacy level stored in PlayerData after purchasing this visible tier. */
 TargetLevel?: number;
 Parent?: string;
 X: number;
 Y: number;
}

export interface UpgradeNodeLocation {
 Node: UpgradeTreeNode;
 Category?: UpgradeCategoryId;
}

export function toRomanNumeral(value: number): string {
 if (value % 1 !== 0 || value <= 0 || value > 3999) return tostring(value);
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

/** Keeps short upgrades intact and compresses longer ones into at most six visible tiers. */
export function upgradeTierTargets(maxLevel: number): number[] {
 const tierCount = math.min(maxLevel, 6);
 const remainingLevels = maxLevel - 1;
 const baseSize = tierCount > 1 ? math.floor(remainingLevels / (tierCount - 1)) : 0;
 const remainder = tierCount > 1 ? remainingLevels % (tierCount - 1) : 0;
 const targets: number[] = [1];
 for (let tier = 2; tier <= tierCount; tier++) {
  const completed = tier - 1;
  targets.push(1 + completed * baseSize + math.min(completed, remainder));
 }
 return targets;
}

export function upgradeTierCount(maxLevel: number): number {
 return upgradeTierTargets(maxLevel).size();
}

export function upgradeTierCost(def: (typeof UPGRADES)[number], tier: number, currentLevel?: number): number {
 const targets = upgradeTierTargets(def.MaxLevel);
 if (tier < 1 || tier > targets.size()) return math.huge;
 const previousTarget = tier === 1 ? 0 : targets[tier - 2];
 const target = targets[tier - 1];
 const firstUnpurchasedLevel = math.max(previousTarget, currentLevel ?? previousTarget);
 let total = 0;
 for (let level = firstUnpurchasedLevel; level < target; level++) total += upgradeCost(def, level);
 return total;
}

const TREE_ORIGINS: Record<UpgradeId, Vector2> = {
 ClickPower: new Vector2(0, 2), AutoClicker: new Vector2(-1, 3), GemBoost: new Vector2(1, 2), RebirthSlots: new Vector2(-1, 1),
 CritChance: new Vector2(0, 0), CritPower: new Vector2(0, 1), ComboPower: new Vector2(0, 0), ComboKeeper: new Vector2(0, 1), ComboSpeed: new Vector2(1, -1), GemFinder: new Vector2(0, 0),
};
const TREE_DIRECTIONS: Record<UpgradeId, Vector2> = {
 ClickPower: new Vector2(1, 0), AutoClicker: new Vector2(-1, 1), GemBoost: new Vector2(0, 1), RebirthSlots: new Vector2(-1, 0),
 CritChance: new Vector2(1, 0), CritPower: new Vector2(1, 0), ComboPower: new Vector2(1, 0), ComboKeeper: new Vector2(1, 0), ComboSpeed: new Vector2(1, 0), GemFinder: new Vector2(1, 0),
};

function upgradeChain(id: UpgradeId, parent?: string): UpgradeTreeNode[] {
 const def = UPGRADES.find((upgrade) => upgrade.Id === id);
 if (!def) return [];
 const origin = TREE_ORIGINS[id];
 const nodes: UpgradeTreeNode[] = [];
 const targets = upgradeTierTargets(def.MaxLevel);
 for (let tier = 1; tier <= targets.size(); tier++) {
  const targetLevel = targets[tier - 1];
  nodes.push({
   Type: "Upgrade",
   Id: upgradeNodeId(id, tier),
   UpgradeId: id,
   Level: tier,
   TargetLevel: targetLevel,
   Parent: tier === 1 ? parent : upgradeNodeId(id, tier - 1),
   X: origin.X + TREE_DIRECTIONS[id].X * (tier - 1),
   Y: origin.Y + TREE_DIRECTIONS[id].Y * (tier - 1),
  });
 }
 return nodes;
}

export const UPGRADE_CATEGORIES: readonly UpgradeCategoryDef[] = [
 { Id: "Precision", Name: "PRECISION", Description: "Critical hit upgrades", Parent: "AutoClicker_I", BaseCost: 100 },
 { Id: "Combo", Name: "COMBO", Description: "Build and maintain powerful combos", Parent: "GemBoost_I", BaseCost: 250 },
 { Id: "Fortune", Name: "FORTUNE", Description: "Find extra gems while clicking", Parent: "RebirthSlots_I", BaseCost: 500 },
];

export function getUpgradeCategory(id: string): UpgradeCategoryDef | undefined {
    for (const category of UPGRADE_CATEGORIES)
         if (category.Id === id)
             return category;
            
    return undefined;
}

function categoryNode(id: UpgradeCategoryId): UpgradeTreeNode {
 const position = id === "Precision" ? new Vector2(-2, 3) : id === "Combo" ? new Vector2(2, 2) : new Vector2(-2, 1);
 return { Type: "Category", Id: id, Parent: getUpgradeCategory(id)!.Parent, X: position.X, Y: position.Y };
}
function featureChain(): UpgradeTreeNode[] {
 const nodes: UpgradeTreeNode[] = [];
 for (let i = 0; i < FEATURE_UNLOCKS.size(); i++) {
  const def = FEATURE_UNLOCKS[i];
  nodes.push({ Type: "Feature", Id: "Unlock_" + def.Id, FeatureId: def.Id, Parent: def.Parent ? "Unlock_" + def.Parent : undefined, X: i === 0 ? -1 : i - 1, Y: i === 0 ? 2 : 1 });
 }
 return nodes;
}
export const MAIN_UPGRADE_TREE: readonly UpgradeTreeNode[] = [
 ...featureChain(),
 ...upgradeChain("ClickPower", "Unlock_Rebirth"),
 ...upgradeChain("AutoClicker", "ClickPower_I"),
 ...upgradeChain("GemBoost", "ClickPower_I"),
 ...upgradeChain("RebirthSlots", "Unlock_Rebirth"),
 categoryNode("Precision"), categoryNode("Combo"), categoryNode("Fortune"),
];

export const CATEGORY_UPGRADE_TREES: Record<UpgradeCategoryId, readonly UpgradeTreeNode[]> = {
 Precision: [
  ...upgradeChain("CritChance"),
  ...upgradeChain("CritPower", "CritChance_I"),
 ],
 Combo: [
  ...upgradeChain("ComboPower"),
  ...upgradeChain("ComboKeeper", "ComboPower_I"),
  ...upgradeChain("ComboSpeed", "ComboPower_I"),
 ],
 Fortune: [
  ...upgradeChain("GemFinder"),
 ],
};

export function isUpgradeCategoryId(id: string): id is UpgradeCategoryId {
 return getUpgradeCategory(id) !== undefined;
}

export function categoryUpgradeKey(id: UpgradeCategoryId): string {
 return `Category_${id}`;
}

export function getUpgradeNodeByName(name: string): UpgradeTreeNode | undefined {
 const direct = getUpgradeNode(name);
 if (direct) return direct;
 let result: UpgradeTreeNode | undefined;
 const scan = (nodes: readonly UpgradeTreeNode[]) => {
  for (const node of nodes) {
   if (node.Type !== "Upgrade" || !node.UpgradeId || !node.Level) continue;
   const def = UPGRADES.find((upgrade) => upgrade.Id === node.UpgradeId);
   if (def && `${def.Name} ${toRomanNumeral(node.Level)}` === name) { if (result) return false; result = node; }
  }
  return true;
 };
 if (!scan(MAIN_UPGRADE_TREE)) return undefined;
 for (const category of UPGRADE_CATEGORIES) if (!scan(CATEGORY_UPGRADE_TREES[category.Id])) return undefined;
 return result;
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
 if (node.Type === "Feature") return node.FeatureId !== undefined && isFeatureUnlocked(data, node.FeatureId);
 if (!node.UpgradeId || !node.Level || !node.TargetLevel) return false;
 return getUpgradeLevel(data, node.UpgradeId) >= node.TargetLevel;
}
export function canAccessUpgradeNode(data: PlayerData, id: string): boolean {
 const location = getUpgradeNodeLocation(id);
 if (!location) return false;
 const node = location.Node;
 if (location.Category && !isCategoryPurchased(data, location.Category)) return false;
 if (node.Type === "Feature") {
  if (!node.FeatureId || isFeatureUnlocked(data, node.FeatureId)) return false;
  if (node.Parent) { const parent = getUpgradeNode(node.Parent); if (!parent || !isUpgradeNodePurchased(data, parent)) return false; }
  return true;
 }
 if (node.Type === "Category") { const parent = getUpgradeNode(node.Parent!); return parent !== undefined && isUpgradeNodePurchased(data, parent); }
 if (!node.UpgradeId || !node.Level || !node.TargetLevel) return false;
 if (node.Parent) { const parent = getUpgradeNode(node.Parent); if (!parent || !isUpgradeNodePurchased(data, parent)) return false; }
 const targets = upgradeTierTargets(getUpgrade(node.UpgradeId)!.MaxLevel);
 const previousTarget = node.Level === 1 ? 0 : targets[node.Level - 2];
 const currentLevel = getUpgradeLevel(data, node.UpgradeId);
 const targetLevel = node.TargetLevel ?? targets[node.Level - 1];
 return previousTarget !== undefined && targetLevel !== undefined && currentLevel >= previousTarget && currentLevel < targetLevel;
}


/** Counts immediately purchasable nodes in the main map and unlocked category maps. */
export function countAffordableUpgradeNodes(
 upgrades: PlayerData["Upgrades"], gems: number, categoryFilter?: UpgradeCategoryId,
 unlocks: Partial<Record<FeatureId, boolean>> = {},
): number {
 const dataLike = { Unlocks: unlocks };
 const isPurchased = (node: UpgradeTreeNode): boolean => {
  if (node.Type === "Category") return ((upgrades as Record<string, number | undefined>)[categoryUpgradeKey(node.Id as UpgradeCategoryId)] ?? 0) > 0;
  if (node.Type === "Feature") return node.FeatureId !== undefined && isFeatureUnlocked(dataLike, node.FeatureId);
  if (!node.UpgradeId || !node.Level) return false;
  return ((upgrades as Record<string, number | undefined>)[node.UpgradeId] ?? 0) >= (node.TargetLevel ?? node.Level);
 };
 const canPurchase = (node: UpgradeTreeNode): boolean => {
  if (node.Type === "Feature") {
   const def = node.FeatureId ? getFeatureUnlock(node.FeatureId) : undefined;
   if (!def || isPurchased(node) || gems < def.Cost) return false;
   if (node.Parent) { const parent = getUpgradeNode(node.Parent); if (!parent || !isPurchased(parent)) return false; }
   return true;
  }
  if (node.Type === "Category") {
   const category = getUpgradeCategory(node.Id), parent = node.Parent ? getUpgradeNode(node.Parent) : undefined;
   return category !== undefined && parent !== undefined && !isPurchased(node) && isPurchased(parent) && gems >= category.BaseCost;
  }
  if (!node.UpgradeId || !node.Level) return false;
  const def = getUpgrade(node.UpgradeId); if (!def) return false;
  const targets = upgradeTierTargets(def.MaxLevel);
  const previousTarget = node.Level === 1 ? 0 : targets[node.Level - 2];
  const currentLevel = (upgrades as Record<string, number | undefined>)[node.UpgradeId] ?? 0;
  const targetLevel = node.TargetLevel;
  if (previousTarget === undefined || targetLevel === undefined || targetLevel !== targets[node.Level - 1] || currentLevel < previousTarget || currentLevel >= targetLevel) return false;
  if (gems < upgradeTierCost(def, node.Level, currentLevel)) return false;
  if (node.Parent) { const parent = getUpgradeNode(node.Parent); if (!parent || !isPurchased(parent)) return false; }
  return true;
 };
 let count = 0;
 if (categoryFilter === undefined) { for (const node of MAIN_UPGRADE_TREE) if (canPurchase(node)) count++; }
 else {
  if (((upgrades as Record<string, number | undefined>)[categoryUpgradeKey(categoryFilter)] ?? 0) <= 0) return 0;
  for (const node of CATEGORY_UPGRADE_TREES[categoryFilter]) if (canPurchase(node)) count++;
  return count;
 }
 for (const category of UPGRADE_CATEGORIES) {
  const categoryNodeEntry = MAIN_UPGRADE_TREE.find((node) => node.Type === "Category" && node.Id === category.Id);
  if (!categoryNodeEntry || !isPurchased(categoryNodeEntry)) continue;
  for (const node of CATEGORY_UPGRADE_TREES[category.Id]) if (canPurchase(node)) count++;
 }
 return count;
}

/** Compatibility helper for callers that only need a yes/no HUD indicator. */
export function hasAffordableUpgrade(
 upgrades: PlayerData["Upgrades"],
 gems: number,
 rebirths: number,
): boolean {
 void rebirths;
 return countAffordableUpgradeNodes(upgrades, gems) > 0;
}

export function validateUpgradeTree(): string[] {
 const errors: string[] = [];
 const nodes: UpgradeTreeNode[] = [];
 const mapById = new Map<string, string>();
 const occupiedByMap = new Map<string, Set<string>>();
 const addMap = (map: string, entries: readonly UpgradeTreeNode[]) => {
  let occupied = occupiedByMap.get(map);
  if (!occupied) { occupied = new Set<string>(); occupiedByMap.set(map, occupied); }
  for (const node of entries) {
   if (mapById.has(node.Id)) errors.push("Duplicate node ID: " + node.Id);
   else mapById.set(node.Id, map);
   const coordinate = node.X + ":" + node.Y;
   if (occupied.has(coordinate)) errors.push("Overlapping nodes at " + coordinate + " in " + map);
   occupied.add(coordinate);
   nodes.push(node);
  }
 };
 addMap("Main", MAIN_UPGRADE_TREE);
 for (const category of UPGRADE_CATEGORIES) addMap(category.Id, CATEGORY_UPGRADE_TREES[category.Id]);
 const byId = new Map<string, UpgradeTreeNode>();
 const names = new Set<string>();
 const coverage = new Map<UpgradeId, Set<number>>();
 for (const node of nodes) byId.set(node.Id, node);
 for (const node of nodes) {
  if (node.X !== node.X || node.Y !== node.Y || math.abs(node.X) === math.huge || math.abs(node.Y) === math.huge) errors.push("Invalid coordinates: " + node.Id);
  if (node.Type === "Upgrade") {
   const def = node.UpgradeId ? UPGRADES.find((upgrade) => upgrade.Id === node.UpgradeId) : undefined;
   if (!def) errors.push("Unknown upgrade: " + node.Id);
   if (!node.Level || node.Level < 1 || node.Level % 1 !== 0 || (def && node.Level > upgradeTierCount(def.MaxLevel))) errors.push("Invalid level: " + node.Id);
  if (def && node.Level && node.TargetLevel !== upgradeTierTargets(def.MaxLevel)[node.Level - 1]) errors.push("Invalid target level: " + node.Id);
   if (def && node.Level) {
    const name = def.Name + " " + toRomanNumeral(node.Level);
    if (names.has(name)) errors.push("Duplicate display name: " + name);
    names.add(name);
    let set = coverage.get(def.Id);
    if (!set) { set = new Set<number>(); coverage.set(def.Id, set); }
    if (set.has(node.Level)) errors.push("Duplicate upgrade level: " + node.Id);
    set.add(node.Level);
   }
  } else if (node.Type === "Feature") { if (!node.FeatureId || !getFeatureUnlock(node.FeatureId)) errors.push("Unknown feature: " + node.Id); } else if (!getUpgradeCategory(node.Id)) errors.push("Unknown category: " + node.Id);
  if (node.Parent) {
   const parent = byId.get(node.Parent);
   if (!parent) errors.push("Missing parent " + node.Parent + " for " + node.Id);
   else if (mapById.get(parent.Id) !== mapById.get(node.Id)) errors.push("Cross-map edge: " + parent.Id + " -> " + node.Id);
   else {
    const dx = node.X - parent.X;
    const dy = node.Y - parent.Y;
    const adjacent = (math.abs(dx) === 1 && dy === 0) || (dx === 0 && math.abs(dy) === 1) || (math.abs(dx) === 1 && math.abs(dy) === 1 && dx + dy === 0);
    if (!adjacent) errors.push("Non-adjacent hex edge: " + parent.Id + " -> " + node.Id);
   }
  }
 }
 for (const def of UPGRADES) {
  const set = coverage.get(def.Id);
  const expectedTiers = upgradeTierCount(def.MaxLevel);
  if (!set || set.size() !== expectedTiers) errors.push("Incomplete tier coverage: " + def.Id);
  else for (let tier = 1; tier <= expectedTiers; tier++) if (!set.has(tier)) errors.push("Missing tier " + def.Id + " " + tier);
 }
 const visiting = new Set<string>();
 const visited = new Set<string>();
 const visit = (id: string) => {
  if (visiting.has(id)) { errors.push("Cycle detected at " + id); return; }
  if (visited.has(id)) return;
  visiting.add(id);
  const parent = byId.get(id)?.Parent;
  if (parent && byId.has(parent)) visit(parent);
  visiting.delete(id); visited.add(id);
 };
 for (const node of nodes) visit(node.Id);
 return errors;
}
const upgradeTreeErrors = validateUpgradeTree();
assert(upgradeTreeErrors.size() === 0, "[UpgradeTree] Invalid graph: " + upgradeTreeErrors.join("; "));
