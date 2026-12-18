import type { PlayerData } from "shared/data/PlayerData";
import { critChance, critMultiplier, UPGRADE_PERCENT } from "./CombatBonuses";
import { startingShards } from "./Economy";
import { PET_CAPACITY, equippedPetLimit, petInventoryLimit } from "./PetCapacity";

export type UpgradeId =
	| "RollSpeed"
	| "TeamPower"
	| "GemBoost"
	| "ShardBonus"
	| "CritChance"
	| "CritPower"
	| "Luck"
	| "Capital"
	| "AutoSkills"
	| "EquipPets"
	| "PetStorage";

export interface UpgradeDef {
	Id: UpgradeId;
	Name: string;
	MaxLevel: number;
	/** Цена первого уровня в гемах. */
	BaseCost: number;
	/** Во сколько раз каждый следующий уровень дороже. */
	CostGrowth: number;
	/** Текст эффекта на данном уровне (0 = не куплено). */
	Describe: (level: number) => string;
	/** Visible upgrade nodes in the tree; omitted upgrades keep the compact three-tier layout. */
	TierCount?: number;
}

export { gemMultiplier } from "./CombatBonuses";

export const UPGRADES: readonly UpgradeDef[] = [
	{ Id: "RollSpeed", Name: "Roll Speed", MaxLevel: 40, BaseCost: 5, CostGrowth: 1.09,
		Describe: level => `+${level * UPGRADE_PERCENT.RollSpeed}% roll speed` },
	{ Id: "ShardBonus", Name: "Shard Yield", MaxLevel: 7, BaseCost: 5, CostGrowth: 1.75,
		Describe: level => `+${level * UPGRADE_PERCENT.ShardBonus}% Shards per enemy` },
	{ Id: "TeamPower", Name: "Team Power", MaxLevel: 9, BaseCost: 12, CostGrowth: 1.55,
		Describe: level => `+${level * UPGRADE_PERCENT.TeamPower}% team damage` },
	{ Id: "GemBoost", Name: "Gem Boost", MaxLevel: 7, BaseCost: 25, CostGrowth: 1.6,
		Describe: level => `+${level * UPGRADE_PERCENT.GemBoost}% rebirth Gems` },
	{ Id: "CritChance", Name: "Crit Chance", MaxLevel: 9, BaseCost: 18, CostGrowth: 1.6,
		Describe: level => string.format("%.1f%% critical chance", critChance(level) * 100) },
	{ Id: "CritPower", Name: "Crit Power", MaxLevel: 7, BaseCost: 30, CostGrowth: 1.6,
		Describe: level => string.format("x%.1f critical damage", critMultiplier(level)) },
	{ Id: "Luck", Name: "Lucky Rolls", MaxLevel: 9, BaseCost: 12, CostGrowth: 1.55,
		Describe: level => `+${level * UPGRADE_PERCENT.Luck}% roll luck` },
	{ Id: "Capital", Name: "Head Start", MaxLevel: 5, BaseCost: 20, CostGrowth: 2,
		Describe: level => `${startingShards(level)} Shards after rebirth` },
	{ Id: "AutoSkills", Name: "Auto Skills", MaxLevel: 1, BaseCost: 65, CostGrowth: 1,
		Describe: level => level > 0 ? "Cast charged skills automatically" : "Manual skills" },
	{
		Id: "EquipPets",
		Name: "Equip Pets",
		MaxLevel: PET_CAPACITY.EquipPets.MaxLevel,
		TierCount: PET_CAPACITY.EquipPets.MaxLevel,
		BaseCost: 90,
		CostGrowth: 2.4,
		Describe: (level) => `Equip up to ${equippedPetLimit(level)} pets`,
	},
	{
		Id: "PetStorage",
		Name: "Pet Storage",
		MaxLevel: PET_CAPACITY.PetStorage.MaxLevel,
		TierCount: PET_CAPACITY.PetStorage.MaxLevel,
		BaseCost: 30,
		CostGrowth: 2.5,
		Describe: (level) => `${petInventoryLimit(level)} pet storage slots`,
	},
];

export function getUpgrade(id: string): UpgradeDef | undefined {
	for (const def of UPGRADES) {
		if (def.Id === id) return def;
	}
	return undefined;
}

export function isUpgradeId(id: string): boolean {
	return getUpgrade(id) !== undefined;
}

/** Цена покупки следующего уровня (level = текущий уровень). */
export function upgradeCost(def: UpgradeDef, level: number): number {
	return math.floor(def.BaseCost * def.CostGrowth ** level);
}

/** Текущий уровень апгрейда в данных игрока (0, если не куплен). */
export function getUpgradeLevel(data: PlayerData, id: UpgradeId): number {
	return (data.Upgrades as Record<string, number | undefined>)[id] ?? 0;
}
