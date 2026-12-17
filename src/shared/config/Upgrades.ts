// shared/config/Upgrades.ts
// Апгрейды за гемы. Сервер по этим данным проверяет покупку, клиент рисует окно.

import type { PlayerData } from "shared/data/PlayerData";
import {
	critChance,
	critMultiplier,
	gemFindChance,
} from "shared/config/ClickBonuses";
import { BASE_REBIRTH_SLOTS, REBIRTH_OPTIONS } from "shared/config/RebirthOptions";
import { EGG_OPEN_AMOUNTS, eggOpenAmount } from "shared/config/EggOpening";
import { PET_CAPACITY, equippedPetLimit, petInventoryLimit } from "shared/config/PetCapacity";

export type UpgradeId =
	| "ClickPower"
	| "AutoClicker"
	| "GemBoost"
	| "RebirthSlots"
	| "CritChance"
	| "CritPower"
	| "GemFinder"
	| "EggOpenAmount"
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

/** Множитель ценности клика: x1.00, x1.15, x1.32, … (каждый уровень умножает на 1.15). */
export function clickPowerMultiplier(level: number): number {
	return 1.15 ** level;
}

/** Автоклики в секунду: каждый уровень ускоряет автокликер, максимум — 10/с. */
export function autoClickRate(level: number): number {
	const rates = [0, 0.5, 1, 1.5, 2, 3, 4, 6, 10];
	return rates[math.clamp(math.floor(level), 0, AUTO_CLICKER_MAX_LEVEL)];
}

/** Maximum BASE upgrade level; keep this as the single source of truth. */
export const AUTO_CLICKER_MAX_LEVEL = 8;

/** Множитель гемов за реберт: x1.00, x1.15, x1.30, … */
export function gemMultiplier(level: number): number {
	return 1 + level * 0.15;
}

/** Сколько кнопок реберта открыто на данном уровне апгрейда. */
export function rebirthSlots(level: number): number {
	return math.min(BASE_REBIRTH_SLOTS + level, REBIRTH_OPTIONS.size());
}

function fmt(n: number): string {
	return string.format("%.2f", n);
}

function pct(n: number): string {
	return `${string.format("%.2f", n * 100)}%`;
}

export const UPGRADES: readonly UpgradeDef[] = [
	{
		Id: "ClickPower",
		Name: "Click Power",
		MaxLevel: 25,
		BaseCost: 5,
		CostGrowth: 1.32,
		Describe: (level) => `Click value x${fmt(clickPowerMultiplier(level))}`,
	},
	{
		Id: "AutoClicker",
		Name: "Auto Clicker",
		MaxLevel: AUTO_CLICKER_MAX_LEVEL,
		BaseCost: 15,
		CostGrowth: 1.8,
		Describe: (level) => (level <= 0 ? "Not unlocked" : `${autoClickRate(level)} auto clicks per second`),
	},
	{
		Id: "GemBoost",
		Name: "Gem Boost",
		MaxLevel: 15,
		BaseCost: 8,
		CostGrowth: 1.4,
		Describe: (level) => `Rebirth gems x${fmt(gemMultiplier(level))}`,
	},
	{
		Id: "RebirthSlots",
		Name: "Rebirth Buttons",
		MaxLevel: REBIRTH_OPTIONS.size() - BASE_REBIRTH_SLOTS,
		BaseCost: 25,
		CostGrowth: 1.9,
		Describe: (level) => `${rebirthSlots(level)} buttons`,
	},
	{
		Id: "CritChance",
		Name: "Crit Chance",
		MaxLevel: 10,
		BaseCost: 40,
		CostGrowth: 1.5,
		Describe: (level) => `Crit chance ${pct(critChance(level))}`,
	},
	{
		Id: "CritPower",
		Name: "Crit Power",
		MaxLevel: 10,
		BaseCost: 60,
		CostGrowth: 1.5,
		Describe: (level) => `Crit hits x${critMultiplier(level)}`,
	},
	{
		Id: "GemFinder",
		Name: "Gem Finder",
		MaxLevel: 10,
		BaseCost: 150,
		CostGrowth: 1.5,
		Describe: (level) => `${pct(gemFindChance(level))} chance to find gems per click`,
	},
	{
		Id: "EggOpenAmount",
		Name: "Egg Amount",
		MaxLevel: EGG_OPEN_AMOUNTS.size() - 1,
		TierCount: 8,
		BaseCost: 10,
		CostGrowth: 1.6,
		Describe: (level) => `Open up to ${eggOpenAmount(level)} eggs at once`,
	},
	{
		Id: "EquipPets",
		Name: "Equip Pets",
		MaxLevel: PET_CAPACITY.EquipPets.MaxLevel,
		TierCount: PET_CAPACITY.EquipPets.MaxLevel,
		BaseCost: 250,
		CostGrowth: 2.4,
		Describe: (level) => `Equip up to ${equippedPetLimit(level)} pets`,
	},
	{
		Id: "PetStorage",
		Name: "Pet Storage",
		MaxLevel: PET_CAPACITY.PetStorage.MaxLevel,
		TierCount: PET_CAPACITY.PetStorage.MaxLevel,
		BaseCost: 200,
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
