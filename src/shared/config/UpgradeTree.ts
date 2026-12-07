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

function upgradeChain(id: UpgradeId, parent?: string): UpgradeTreeNode[] {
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
   X: 0,
   Y: 0,
  });
 }
 return nodes;
}

export const UPGRADE_CATEGORIES: readonly UpgradeCategoryDef[] = [
 { Id: "Precision", Name: "PRECISION", Description: "Critical hit upgrades", Parent: "ClickPower_I", BaseCost: 100 },
 { Id: "Combo", Name: "COMBO", Description: "Build and maintain powerful combos", Parent: "AutoClicker_I", BaseCost: 250 },
 { Id: "Fortune", Name: "FORTUNE", Description: "Find extra gems while clicking", Parent: "GemBoost_I", BaseCost: 500 },
];

export function getUpgradeCategory(id: string): UpgradeCategoryDef | undefined {
    for (const category of UPGRADE_CATEGORIES)
         if (category.Id === id)
             return category;
            
    return undefined;
}

function categoryNode(id: UpgradeCategoryId): UpgradeTreeNode {
 return { Type: "Category", Id: id, Parent: getUpgradeCategory(id)!.Parent, X: 0, Y: 0 };
}

interface ManualBranchLayout {
 origin: Vector2;
 direction: Vector2;
 step: number;
}

const MAIN_BRANCH_LAYOUT: Record<string, ManualBranchLayout> = {
 ClickPower: { origin: new Vector2(0, 0), direction: new Vector2(1, 0), step: 142 },
 AutoClicker: { origin: new Vector2(245, -150), direction: new Vector2(1, -0.12), step: 142 },
 GemBoost: { origin: new Vector2(245, 150), direction: new Vector2(1, 0.12), step: 142 },
 RebirthSlots: { origin: new Vector2(485, -270), direction: new Vector2(0.7, -0.7), step: 142 },
 CritChance: { origin: new Vector2(0, 0), direction: new Vector2(1, -0.08), step: 142 },
 CritPower: { origin: new Vector2(245, -100), direction: new Vector2(1, -0.1), step: 142 },
 ComboPower: { origin: new Vector2(0, 0), direction: new Vector2(1, 0), step: 142 },
 ComboKeeper: { origin: new Vector2(245, -105), direction: new Vector2(1, -0.1), step: 142 },
 ComboSpeed: { origin: new Vector2(245, 105), direction: new Vector2(1, 0.1), step: 142 },
 GemFinder: { origin: new Vector2(0, 0), direction: new Vector2(1, 0), step: 142 },
};

const MAIN_SPECIAL_POSITIONS: Record<UpgradeCategoryId, Vector2> = {
 Precision: new Vector2(500, 15),
 Combo: new Vector2(500, -165),
 Fortune: new Vector2(500, 165),
};

function applyManualLayout(nodes: UpgradeTreeNode[], categoryTree = false): readonly UpgradeTreeNode[] {
 for (const node of nodes) {
  if (node.Type === "Category") {
   const position = MAIN_SPECIAL_POSITIONS[node.Id as UpgradeCategoryId];
   node.X = position.X;
   node.Y = position.Y;
   continue;
  }

  const branch = MAIN_BRANCH_LAYOUT[node.UpgradeId ?? ""];
  if (!branch) continue;
  const level = math.max(1, node.Level ?? 1);
  node.X = branch.origin.X + branch.direction.X * (level - 1) * branch.step;
  node.Y = branch.origin.Y + branch.direction.Y * (level - 1) * branch.step;

  if (!categoryTree && node.UpgradeId === "AutoClicker" && level > 1) {
   node.Y -= 8;
  }
 }
 return nodes;
}

export const MAIN_UPGRADE_TREE: readonly UpgradeTreeNode[] = applyManualLayout([
 ...upgradeChain("ClickPower"),
 ...upgradeChain("AutoClicker", "ClickPower_I"),
 ...upgradeChain("GemBoost", "ClickPower_I"),
 ...upgradeChain("RebirthSlots", "AutoClicker_I"),
 categoryNode("Precision"),
 categoryNode("Combo"),
 categoryNode("Fortune"),
]);

export const CATEGORY_UPGRADE_TREES: Record<UpgradeCategoryId, readonly UpgradeTreeNode[]> = {
 Precision: applyManualLayout([
  ...upgradeChain("CritChance"),
  ...upgradeChain("CritPower", "CritChance_I"),
 ], true),
 Combo: applyManualLayout([
  ...upgradeChain("ComboPower"),
  ...upgradeChain("ComboKeeper", "ComboPower_I"),
  ...upgradeChain("ComboSpeed", "ComboPower_I"),
 ], true),
 Fortune: applyManualLayout([
  ...upgradeChain("GemFinder"),
 ], true),
};

export function isUpgradeCategoryId(id: string): id is UpgradeCategoryId {
 return getUpgradeCategory(id) !== undefined;
}

export function categoryUpgradeKey(id: UpgradeCategoryId): string {
 return `Category_${id}`;
}

export function getUpgradeNodeByName(name: string): UpgradeTreeNode | undefined {
 let result: UpgradeTreeNode | undefined;
 const scan = (nodes: readonly UpgradeTreeNode[]) => { for (const node of nodes) { if (node.Type !== "Upgrade" || !node.UpgradeId || !node.Level) continue; const def = UPGRADES.find((upgrade) => upgrade.Id === node.UpgradeId); if (def && `${def.Name} ${toRomanNumeral(node.Level)}` === name) { if (result) return false; result = node; } } return true; };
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


export function validateUpgradeTree(): string[] {
 const errors: string[] = [];
 const nodes: UpgradeTreeNode[] = [];
 const mapById = new Map<string, string>();
 const addMap = (map: string, entries: readonly UpgradeTreeNode[]) => { for (const node of entries) { if (mapById.has(node.Id)) errors.push("Duplicate node ID: " + node.Id); else mapById.set(node.Id, map); nodes.push(node); } };
 addMap("Main", MAIN_UPGRADE_TREE);
 for (const category of UPGRADE_CATEGORIES) addMap(category.Id, CATEGORY_UPGRADE_TREES[category.Id]);
 const byId = new Map<string, UpgradeTreeNode>();
 const names = new Set<string>();
 const coverage = new Map<UpgradeId, Set<number>>();
 for (const node of nodes) byId.set(node.Id, node);
 for (const node of nodes) {
  if (node.X < 0 || node.Y < 0 || node.X % 1 !== 0 || node.Y % 1 !== 0) errors.push("Invalid coordinates: " + node.Id);
  if (node.Type === "Upgrade") {
   const def = node.UpgradeId ? UPGRADES.find((upgrade) => upgrade.Id === node.UpgradeId) : undefined;
   if (!def) errors.push("Unknown upgrade: " + node.Id);
   if (!node.Level || node.Level < 1 || node.Level % 1 !== 0 || (def && node.Level > def.MaxLevel)) errors.push("Invalid level: " + node.Id);
   if (def && node.Level) {
    const name = def.Name + " " + toRomanNumeral(node.Level);
    if (names.has(name)) errors.push("Duplicate display name: " + name);
    names.add(name);
    let set = coverage.get(def.Id);
    if (!set) { set = new Set<number>(); coverage.set(def.Id, set); }
    if (set.has(node.Level)) errors.push("Duplicate upgrade level: " + node.Id);
    set.add(node.Level);
   }
  } else if (!getUpgradeCategory(node.Id)) errors.push("Unknown category: " + node.Id);
  if (node.Parent) {
   const parent = byId.get(node.Parent);
   if (!parent) errors.push("Missing parent " + node.Parent + " for " + node.Id);
   else if (mapById.get(parent.Id) !== mapById.get(node.Id)) errors.push("Cross-map edge: " + parent.Id + " -> " + node.Id);
  }
 }
 for (const def of UPGRADES) {
  const set = coverage.get(def.Id);
  if (!set || set.size() !== def.MaxLevel) errors.push("Incomplete level coverage: " + def.Id);
  else for (let level = 1; level <= def.MaxLevel; level++) if (!set.has(level)) errors.push("Missing level " + def.Id + " " + level);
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
