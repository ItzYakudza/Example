// shared/config/Upgrades.ts
// Апгрейды за гемы. Сервер по этим данным проверяет покупку, клиент рисует окно.

import { PlayerData } from "shared/data/PlayerData";
import {
	autoPowerMultiplier,
	comboBonus,
	comboCap,
	comboWindow,
	critChance,
	critMultiplier,
	gemFindChance,
} from "shared/config/ClickBonuses";
import { BASE_REBIRTH_SLOTS, REBIRTH_OPTIONS } from "shared/config/RebirthOptions";

export type UpgradeId =
	| "ClickPower"
	| "AutoClicker"
	| "GemBoost"
	| "RebirthSlots"
	| "CritChance"
	| "CritPower"
	| "ComboPower"
	| "ComboKeeper"
	| "ComboSpeed"
	| "AutoPower"
	| "GemFinder";

export interface UpgradeDef {
	Id: UpgradeId;
	Name: string;
	MaxLevel: number;
	/** Цена первого уровня в гемах. */
	BaseCost: number;
	/** Во сколько раз каждый следующий уровень дороже. */
	CostGrowth: number;
	/** Сколько ребертов нужно, чтобы апгрейд открылся (0 = доступен сразу). */
	RequiredRebirths: number;
	/** Текст эффекта на данном уровне (0 = не куплено). */
	Describe: (level: number) => string;
}

/** Множитель ценности клика: x1.00, x1.15, x1.32, … (каждый уровень умножает на 1.15). */
export function clickPowerMultiplier(level: number): number {
	return 1.15 ** level;
}

/** Автоклики в секунду: 0, 1, 3, 6, 10, 15, … (0 = автокликер не куплен). */
export function autoClickRate(level: number): number {
	return (level * (level + 1)) / 2;
}

/** Maximum BASE upgrade level; keep this as the single source of truth. */
export const AUTO_CLICKER_MAX_LEVEL = 8;

/** FAST game-pass mode is twice the maximum BASE speed. */
export const FAST_AUTO_RATE = autoClickRate(AUTO_CLICKER_MAX_LEVEL) * 2;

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
		RequiredRebirths: 0,
		Describe: (level) => `Click value x${fmt(clickPowerMultiplier(level))}`,
	},
	{
		Id: "AutoClicker",
		Name: "Auto Clicker",
		MaxLevel: AUTO_CLICKER_MAX_LEVEL,
		BaseCost: 15,
		CostGrowth: 1.8,
		RequiredRebirths: 0,
		Describe: (level) => (level <= 0 ? "Not unlocked" : `${autoClickRate(level)} auto clicks per second`),
	},
	{
		Id: "GemBoost",
		Name: "Gem Boost",
		MaxLevel: 15,
		BaseCost: 8,
		CostGrowth: 1.4,
		RequiredRebirths: 0,
		Describe: (level) => `Rebirth gems x${fmt(gemMultiplier(level))}`,
	},
	{
		Id: "RebirthSlots",
		Name: "Rebirth Buttons",
		MaxLevel: REBIRTH_OPTIONS.size() - BASE_REBIRTH_SLOTS,
		BaseCost: 25,
		CostGrowth: 1.9,
		RequiredRebirths: 0,
		Describe: (level) => `${rebirthSlots(level)} buttons`,
	},
	{
		Id: "CritChance",
		Name: "Crit Chance",
		MaxLevel: 10,
		BaseCost: 40,
		CostGrowth: 1.5,
		RequiredRebirths: 3,
		Describe: (level) => `Crit chance ${pct(critChance(level))}`,
	},
	{
		Id: "ComboPower",
		Name: "Combo Power",
		MaxLevel: 10,
		BaseCost: 50,
		CostGrowth: 1.5,
		RequiredRebirths: 5,
		Describe: (level) => `Max combo x${fmt(1 + comboBonus(level))}`,
	},
	{
		Id: "ComboKeeper",
		Name: "Combo Keeper",
		MaxLevel: 8,
		BaseCost: 40,
		CostGrowth: 1.45,
		RequiredRebirths: 5,
		Describe: (level) => `Combo lasts ${fmt(comboWindow(level))} s`,
	},
	{
		Id: "CritPower",
		Name: "Crit Power",
		MaxLevel: 10,
		BaseCost: 60,
		CostGrowth: 1.5,
		RequiredRebirths: 8,
		Describe: (level) => `Crit hits x${critMultiplier(level)}`,
	},
	{
		Id: "ComboSpeed",
		Name: "Combo Speed",
		MaxLevel: 8,
		BaseCost: 80,
		CostGrowth: 1.5,
		RequiredRebirths: 10,
		Describe: (level) => `Max combo after ${comboCap(level)} clicks`,
	},
	{
		Id: "AutoPower",
		Name: "Auto Power",
		MaxLevel: 10,
		BaseCost: 100,
		CostGrowth: 1.5,
		RequiredRebirths: 15,
		Describe: (level) => `Auto clicks x${fmt(autoPowerMultiplier(level))}`,
	},
	{
		Id: "GemFinder",
		Name: "Gem Finder",
		MaxLevel: 10,
		BaseCost: 150,
		CostGrowth: 1.5,
		RequiredRebirths: 20,
		Describe: (level) => `${pct(gemFindChance(level))} chance to find gems per click`,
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

/** Сумма максимальных уровней всех апгрейдов (цель ачивки «купи всё»). */
export function totalMaxLevels(): number {
	let total = 0;
	for (const def of UPGRADES) total += def.MaxLevel;
	return total;
}

/** Текущий уровень апгрейда в данных игрока (0, если не куплен). */
export function getUpgradeLevel(data: PlayerData, id: UpgradeId): number {
	return (data.Upgrades as Record<string, number | undefined>)[id] ?? 0;
}
