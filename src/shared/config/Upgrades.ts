// shared/config/Upgrades.ts
// Апгрейды за гемы. Сервер по этим данным проверяет покупку, клиент рисует окно.

import { PlayerData } from "shared/data/PlayerData";
import { BASE_REBIRTH_SLOTS, REBIRTH_OPTIONS } from "shared/config/RebirthOptions";

export type UpgradeId = "ClickPower" | "AutoClicker" | "GemBoost" | "RebirthSlots";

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
}

/** Множитель ценности клика: x1.00, x1.25, x1.56, … (каждый уровень умножает на 1.25). */
export function clickPowerMultiplier(level: number): number {
	return 1.25 ** level;
}

/** Автоклики в секунду: 0, 1, 3, 6, 10, 15 (0 = автокликер не куплен). */
export function autoClickRate(level: number): number {
	return (level * (level + 1)) / 2;
}

/** Множитель гемов за реберт: x1.0, x1.1, x1.2, … */
export function gemMultiplier(level: number): number {
	return 1 + level * 0.1;
}

/** Сколько кнопок реберта открыто на данном уровне апгрейда. */
export function rebirthSlots(level: number): number {
	return math.min(BASE_REBIRTH_SLOTS + level, REBIRTH_OPTIONS.size());
}

function fmt(n: number): string {
	return string.format("%.2f", n);
}

export const UPGRADES: readonly UpgradeDef[] = [
	{
		Id: "ClickPower",
		Name: "Click Power",
		MaxLevel: 10,
		BaseCost: 5,
		CostGrowth: 1.5,
		Describe: (level) => `Click value x${fmt(clickPowerMultiplier(level))}`,
	},
	{
		Id: "AutoClicker",
		Name: "Auto Clicker",
		MaxLevel: 5,
		BaseCost: 15,
		CostGrowth: 1.8,
		Describe: (level) => (level <= 0 ? "Not unlocked" : `${autoClickRate(level)} auto clicks per second`),
	},
	{
		Id: "GemBoost",
		Name: "Gem Boost",
		MaxLevel: 10,
		BaseCost: 8,
		CostGrowth: 1.4,
		Describe: (level) => `Rebirth gems x${fmt(gemMultiplier(level))}`,
	},
	{
		Id: "RebirthSlots",
		Name: "Rebirth Buttons",
		MaxLevel: REBIRTH_OPTIONS.size() - BASE_REBIRTH_SLOTS,
		BaseCost: 25,
		CostGrowth: 1.7,
		Describe: (level) => `${rebirthSlots(level)} rebirth buttons unlocked`,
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
