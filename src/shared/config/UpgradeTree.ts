import type { PlayerData } from "shared/data/PlayerData";
import { UPGRADES, getUpgrade, getUpgradeLevel, upgradeCost } from "shared/config/Upgrades";
import type { UpgradeId } from "shared/config/Upgrades";

export type UpgradeCategoryId = "Precision" | "Fortune" | "Pets";

export interface MysterySlotDef {
	q: number;
	r: number;
	/** ID узла, после покупки которого появляется заглушка. Если не задан — видна сразу. */
	unlockAfter?: string;
}

export const MYSTERY_SLOTS: Record<"Main" | UpgradeCategoryId, readonly MysterySlotDef[]> = {
	Main: [
		{ q: -1, r: -3, unlockAfter: "ClickPower_III" },
		{ q: 3, r: -1, unlockAfter: "GemBoost_II" },
		{ q: -3, r: 3, unlockAfter: "RebirthSlots_II" },
		{ q: -2, r: 0, unlockAfter: "Pets" },
	],
	Precision: [
		{ q: 0, r: 1 },
		{ q: 1, r: 0 },
	],
	Fortune: [
		{ q: -1, r: 1 },
		{ q: 0, r: 1 },
		{ q: 1, r: 0 },
	],
	Pets: [],
};

export interface UpgradeCategoryDef {
	Id: UpgradeCategoryId;
	Name: string;
	Description: string;
	Parent: string;
}

export interface HexCoord {
	q: number;
	r: number;
}

export interface UpgradeTreeNode {
	Type: "Upgrade" | "Category";
	Id: string;
	UpgradeId?: UpgradeId;
	Level?: number;
	TargetLevel?: number;
	Parent?: string;
	Coord?: HexCoord;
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

/** Distributes upgrade levels across the requested number of visible tree nodes. */
export function upgradeTierTargets(maxLevel: number, requestedTiers = 3): number[] {
	const tierCount = math.min(maxLevel, requestedTiers);
	if (tierCount <= 0) return [];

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

export function upgradeTierCount(maxLevel: number, requestedTiers = 3): number {
	return upgradeTierTargets(maxLevel, requestedTiers).size();
}

export function upgradeTierCost(def: (typeof UPGRADES)[number], tier: number, currentLevel?: number): number {
	const targets = upgradeTierTargets(def.MaxLevel, def.TierCount);
	if (tier < 1 || tier > targets.size()) return math.huge;
	const previousTarget = tier === 1 ? 0 : targets[tier - 2];
	const target = targets[tier - 1];
	const firstUnpurchasedLevel = math.max(previousTarget, currentLevel ?? previousTarget);
	let total = 0;
	for (let level = firstUnpurchasedLevel; level < target; level++) total += upgradeCost(def, level);
	return total;
}

const UPGRADE_NODE_COORDS: Record<string, HexCoord> = {
	// Main map: compact branches around the central hub.
	ClickPower_I: { q: 0, r: -1 },
	ClickPower_II: { q: -1, r: -1 },
	ClickPower_III: { q: -1, r: -2 },
	AutoClicker_I: { q: 1, r: -2 },
	AutoClicker_II: { q: 2, r: -2 },
	AutoClicker_III: { q: 2, r: -3 },
	Precision: { q: 1, r: -3 },
	GemBoost_I: { q: 1, r: -1 },
	GemBoost_II: { q: 2, r: -1 },
	GemBoost_III: { q: 2, r: 0 },
	RebirthSlots_I: { q: -1, r: 1 },
	RebirthSlots_II: { q: -2, r: 2 },
	RebirthSlots_III: { q: -3, r: 2 },
	Fortune: { q: -1, r: 2 },
	// Pets: three branches, with eight visible egg-opening tiers.
	Pets: { q: -1, r: 0 },
	EggOpenAmount_I: { q: 0, r: -1 },
	EggOpenAmount_II: { q: 0, r: -2 },
	EggOpenAmount_III: { q: 0, r: -3 },
	EggOpenAmount_IV: { q: 0, r: -4 },
	EggOpenAmount_V: { q: 0, r: -5 },
	EggOpenAmount_VI: { q: 0, r: -6 },
	EggOpenAmount_VII: { q: 0, r: -7 },
	EggOpenAmount_VIII: { q: 0, r: -8 },
	EquipPets_I: { q: 1, r: 0 },
	EquipPets_II: { q: 2, r: 0 },
	PetStorage_I: { q: -1, r: 0 },
	PetStorage_II: { q: -2, r: 0 },

	// Precision: two compact three-tier branches.
	CritChance_I: { q: -1, r: 0 },
	CritChance_II: { q: -2, r: 0 },
	CritChance_III: { q: -2, r: 1 },
	CritPower_I: { q: 0, r: -1 },
	CritPower_II: { q: 1, r: -2 },
	CritPower_III: { q: 2, r: -2 },

	// Fortune: the three upgrade tiles occupy alternating ring positions.
	GemFinder_I: { q: -1, r: 0 },
	GemFinder_II: { q: 0, r: -1 },
	GemFinder_III: { q: 1, r: -1 },
};

function upgradeChain(id: UpgradeId, parent?: string): UpgradeTreeNode[] {
	const def = UPGRADES.find((upgrade) => upgrade.Id === id);
	if (!def) return [];
	const nodes: UpgradeTreeNode[] = [];
	const targets = upgradeTierTargets(def.MaxLevel, def.TierCount);
	for (let tier = 1; tier <= targets.size(); tier++) {
		const targetLevel = targets[tier - 1];
		nodes.push({
			Type: "Upgrade",
			Id: upgradeNodeId(id, tier),
			UpgradeId: id,
			Level: tier,
			TargetLevel: targetLevel,
			Parent: tier === 1 ? parent : upgradeNodeId(id, tier - 1),
			Coord: UPGRADE_NODE_COORDS[upgradeNodeId(id, tier)],
		});
	}
	return nodes;
}

export const UPGRADE_CATEGORIES: readonly UpgradeCategoryDef[] = [
	{ Id: "Precision", Name: "PRECISION", Description: "Critical hit upgrades", Parent: "AutoClicker_I" },
	{ Id: "Fortune", Name: "FORTUNE", Description: "Find extra gems while clicking", Parent: "RebirthSlots_I" },
	{ Id: "Pets", Name: "PETS", Description: "Expand your pet team, storage and egg hatching", Parent: "ClickPower_I" },
];

export function getUpgradeCategory(id: string): UpgradeCategoryDef | undefined {
	for (const category of UPGRADE_CATEGORIES) {
		if (category.Id === id) return category;
	}
	return undefined;
}

function categoryNode(id: UpgradeCategoryId): UpgradeTreeNode {
	return { Type: "Category", Id: id, Parent: getUpgradeCategory(id)!.Parent, Coord: UPGRADE_NODE_COORDS[id] };
}

export const MAIN_UPGRADE_TREE: readonly UpgradeTreeNode[] = [
	...upgradeChain("ClickPower"),
	...upgradeChain("AutoClicker", "ClickPower_I"),
	...upgradeChain("GemBoost", "ClickPower_I"),
	...upgradeChain("RebirthSlots"),
	categoryNode("Precision"),
	categoryNode("Fortune"),
	categoryNode("Pets"),
];

export const CATEGORY_UPGRADE_TREES: Record<UpgradeCategoryId, readonly UpgradeTreeNode[]> = {
	Precision: [
		...upgradeChain("CritChance"),
		...upgradeChain("CritPower", "CritChance_I"),
	],
	Fortune: [
		...upgradeChain("GemFinder"),
	],
	Pets: [
		...upgradeChain("EggOpenAmount"),
		...upgradeChain("EquipPets"),
		...upgradeChain("PetStorage"),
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
			if (def && `${def.Name} ${toRomanNumeral(node.Level)}` === name) {
				if (result) return false;
				result = node;
			}
		}
		return true;
	};
	if (!scan(MAIN_UPGRADE_TREE)) return undefined;
	for (const category of UPGRADE_CATEGORIES) {
		if (!scan(CATEGORY_UPGRADE_TREES[category.Id])) return undefined;
	}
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
	const category = getUpgradeCategory(id);
	const parent = category ? getUpgradeNode(category.Parent) : undefined;
	return parent !== undefined && isUpgradeNodePurchased(data, parent);
}

export function isUpgradeNodePurchased(data: PlayerData, node: UpgradeTreeNode): boolean {
	if (node.Type === "Category") return isCategoryPurchased(data, node.Id as UpgradeCategoryId);
	if (!node.UpgradeId || !node.Level || !node.TargetLevel) return false;
	return getUpgradeLevel(data, node.UpgradeId) >= node.TargetLevel;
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
	if (!node.UpgradeId || !node.Level || !node.TargetLevel) return false;
	if (node.Parent) {
		const parent = getUpgradeNode(node.Parent);
		if (!parent || !isUpgradeNodePurchased(data, parent)) return false;
	}
	const targets = upgradeTierTargets(getUpgrade(node.UpgradeId)!.MaxLevel, getUpgrade(node.UpgradeId)!.TierCount);
	const previousTarget = node.Level === 1 ? 0 : targets[node.Level - 2];
	const currentLevel = getUpgradeLevel(data, node.UpgradeId);
	const targetLevel = node.TargetLevel ?? targets[node.Level - 1];
	return (
		previousTarget !== undefined &&
		targetLevel !== undefined &&
		currentLevel >= previousTarget &&
		currentLevel < targetLevel
	);
}

/** Counts immediately purchasable nodes in the main map and unlocked category maps. */
export function countAffordableUpgradeNodes(
	upgrades: PlayerData["Upgrades"],
	gems: number,
	categoryFilter?: UpgradeCategoryId,
): number {
	const isPurchased = (node: UpgradeTreeNode): boolean => {
		if (node.Type === "Category") {
			const parent = node.Parent ? getUpgradeNode(node.Parent) : undefined;
			return parent !== undefined && isPurchased(parent);
		}
		if (!node.UpgradeId || !node.Level) return false;
		return (
			((upgrades as Record<string, number | undefined>)[node.UpgradeId] ?? 0) >=
(node.TargetLevel ?? node.Level)
);
};
const canPurchase = (node: UpgradeTreeNode): boolean => {
if (node.Type === "Category") return false;
if (!node.UpgradeId || !node.Level) return false;
const def = getUpgrade(node.UpgradeId);
if (!def) return false;
const targets = upgradeTierTargets(def.MaxLevel, def.TierCount);
const previousTarget = node.Level === 1 ? 0 : targets[node.Level - 2];
const currentLevel = (upgrades as Record<string, number | undefined>)[node.UpgradeId] ?? 0;
const targetLevel = node.TargetLevel;
if (
previousTarget === undefined ||
targetLevel === undefined ||
targetLevel !== targets[node.Level - 1] ||
currentLevel < previousTarget ||
currentLevel >= targetLevel
) {
return false;
}
if (gems < upgradeTierCost(def, node.Level, currentLevel)) return false;
if (node.Parent) {
const parent = getUpgradeNode(node.Parent);
if (!parent || !isPurchased(parent)) return false;
}
return true;
};
let count = 0;
if (categoryFilter === undefined) {
for (const node of MAIN_UPGRADE_TREE) if (canPurchase(node)) count++;
} else {
const categoryDef = getUpgradeCategory(categoryFilter);
const categoryParent = categoryDef ? getUpgradeNode(categoryDef.Parent) : undefined;
if (!categoryParent || !isPurchased(categoryParent)) return 0;
for (const node of CATEGORY_UPGRADE_TREES[categoryFilter]) if (canPurchase(node)) count++;
return count;
}
for (const category of UPGRADE_CATEGORIES) {
const categoryParent = getUpgradeNode(category.Parent);
if (!categoryParent || !isPurchased(categoryParent)) continue;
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

	const addMap = (map: string, entries: readonly UpgradeTreeNode[]) => {
		for (const node of entries) {
			if (mapById.has(node.Id)) errors.push("Duplicate node ID: " + node.Id);
			else mapById.set(node.Id, map);
			nodes.push(node);
		}
	};

	addMap("Main", MAIN_UPGRADE_TREE);
	for (const category of UPGRADE_CATEGORIES) addMap(category.Id, CATEGORY_UPGRADE_TREES[category.Id]);

	const byId = new Map<string, UpgradeTreeNode>();
	const names = new Set<string>();
	const coverage = new Map<UpgradeId, Set<number>>();
	for (const node of nodes) byId.set(node.Id, node);

	const validateMapCoordinates = (
		map: "Main" | UpgradeCategoryId,
		entries: readonly UpgradeTreeNode[],
	) => {
		const occupied = new Map<string, string>();
		const hexDistance = (a: HexCoord, b: HexCoord) => {
			const q = a.q - b.q;
			const r = a.r - b.r;
			return math.max(math.abs(q), math.abs(r), math.abs(q + r));
		};
		const reserve = (q: number, r: number, label: string) => {
			const key = `${q},${r}`;
			const previous = occupied.get(key);
			if (previous) errors.push(`Coordinate collision on ${map} at (${q}, ${r}): ${previous} / ${label}`);
			else occupied.set(key, label);
		};

reserve(0, 0, "Hub");
for (const node of entries) {
if (!node.Coord) {
errors.push("Missing coordinates: " + map + "/" + node.Id);
continue;
}
reserve(node.Coord.q, node.Coord.r, node.Id);
const parentCoord = node.Parent ? entries.find((entry) => entry.Id === node.Parent)?.Coord : { q: 0, r: 0 };
if (parentCoord && hexDistance(node.Coord, parentCoord) !== 1) {
errors.push("Non-adjacent tree edge on " + map + ": " + (node.Parent ?? "Hub") + " -> " + node.Id);
}
}
for (let index = 0; index < MYSTERY_SLOTS[map].size(); index++) {
const slot = MYSTERY_SLOTS[map][index];
reserve(slot.q, slot.r, "Mystery_" + index);
if (slot.unlockAfter) {
const trigger = entries.find((node) => node.Id === slot.unlockAfter);
if (!trigger) {
errors.push("Unknown mystery unlock node on " + map + ": " + slot.unlockAfter);
} else if (trigger.Coord && hexDistance(slot, trigger.Coord) !== 1) {
errors.push("Non-adjacent mystery slot on " + map + ": " + slot.unlockAfter);
}
}
}
};
validateMapCoordinates("Main", MAIN_UPGRADE_TREE);
for (const category of UPGRADE_CATEGORIES) {
validateMapCoordinates(category.Id, CATEGORY_UPGRADE_TREES[category.Id]);
}
for (const node of nodes) {
if (node.Type === "Upgrade") {
const def = node.UpgradeId ? UPGRADES.find((upgrade) => upgrade.Id === node.UpgradeId) : undefined;
if (!def) errors.push("Unknown upgrade: " + node.Id);
if (
!node.Level ||
node.Level < 1 ||
node.Level % 1 !== 0 ||
(def && node.Level > upgradeTierCount(def.MaxLevel, def.TierCount))
) {
errors.push("Invalid level: " + node.Id);
}
if (def && node.Level && node.TargetLevel !== upgradeTierTargets(def.MaxLevel, def.TierCount)[node.Level - 1]) {
errors.push("Invalid target level: " + node.Id);
}
if (def && node.Level) {
const name = def.Name + " " + toRomanNumeral(node.Level);
if (names.has(name)) errors.push("Duplicate display name: " + name);
names.add(name);
let set = coverage.get(def.Id);
if (!set) {
set = new Set<number>();
coverage.set(def.Id, set);
}
if (set.has(node.Level)) errors.push("Duplicate upgrade level: " + node.Id);
set.add(node.Level);
}
} else if (!getUpgradeCategory(node.Id)) {
errors.push("Unknown category: " + node.Id);
}
if (node.Parent) {
const parent = byId.get(node.Parent);
if (!parent) {
errors.push("Missing parent " + node.Parent + " for " + node.Id);
} else {
const parentMap = mapById.get(parent.Id);
const nodeMap = mapById.get(node.Id);
const isCategoryEntryFromMain = nodeMap !== "Main" && parentMap === "Main";
if (parentMap !== nodeMap && !isCategoryEntryFromMain) {
errors.push("Cross-map edge: " + parent.Id + " -> " + node.Id);
}
}
}
}
for (const def of UPGRADES) {
const set = coverage.get(def.Id);
const expectedTiers = upgradeTierCount(def.MaxLevel, def.TierCount);
if (!set || set.size() !== expectedTiers) {
errors.push("Incomplete tier coverage: " + def.Id);
} else {
for (let tier = 1; tier <= expectedTiers; tier++) {
if (!set.has(tier)) errors.push("Missing tier " + def.Id + " " + tier);
const nodeId = upgradeNodeId(def.Id, tier);
const node = byId.get(nodeId);
if (!node?.Coord) errors.push("Missing tier coordinates: " + nodeId);
}
}
}
const visiting = new Set<string>();
const visited = new Set<string>();
const visit = (id: string) => {
if (visiting.has(id)) {
errors.push("Cycle detected at " + id);
return;
}
if (visited.has(id)) return;
visiting.add(id);
const parent = byId.get(id)?.Parent;
if (parent && byId.has(parent)) visit(parent);
visiting.delete(id);
visited.add(id);
};
for (const node of nodes) visit(node.Id);
return errors;
}
const upgradeTreeErrors = validateUpgradeTree();
assert(upgradeTreeErrors.size() === 0, "[UpgradeTree] Invalid graph: " + upgradeTreeErrors.join("; "));