// shared/config/Economy.ts
// Баланс игры в одном месте: сервер по этим формулам считает, клиент по ним же показывает цифры.

import { clickPowerMultiplier, gemMultiplier } from "shared/config/Upgrades";

// ---------- Реберты ----------
// Сила клика растёт линейно: +0.5x за каждый реберт.
// Цена реберта не умножается на силу клика: 400 + 150 за каждый уже сделанный реберт.

const REBIRTH_BASE_CLICKS = 400;
/** Каждые сколько ребертов даётся веха. */
export const MILESTONE_EVERY = 25;

/** Цена одного следующего реберта. Растёт линейно и не зависит от множителя силы клика. */
export function rebirthCost(rebirths: number): number {
	return math.floor(REBIRTH_BASE_CLICKS + 150 * rebirths);
}

/** Гемы за реберт (rebirths = сколько ребертов было ДО этого). */
export function rebirthGems(rebirths: number): number {
	return 5 + rebirths * 2;
}

export { REBIRTH_OPTIONS, isRebirthOption } from "shared/config/RebirthOptions";

export function rebirthBatchCost(rebirths: number, count: number): number {
	if (count <= 0) return 0;

	// Сумма цен 400 + 150r для r = rebirths .. rebirths + count - 1.
	const n = count;
	const sumRebirths = (n * (2 * rebirths + n - 1)) / 2;
	return math.floor(REBIRTH_BASE_CLICKS * n + 150 * sumRebirths);
}

export function rebirthBatchGems(rebirths: number, count: number, gemBoostLevel = 0): number {
	if (count <= 0) return 0;
	const n = count;
	const r = rebirths;
	const total = 5 * n + 2 * n * r + n * (n - 1);
	return math.floor(total * gemMultiplier(gemBoostLevel));
}

// ---------- Клики ----------

/** Множитель силы клика от ребертов: x1, x1.5, x2, x2.5, … */
export function clickMultiplier(rebirths: number): number {
	return 1 + rebirths * 0.5;
}

/** Сколько кликов даёт один клик (без комбо, крита и события) при ребертах и уровне апгрейда ClickPower. */
export function clickAmount(rebirths: number, clickPowerLevel = 0): number {
	return clickMultiplier(rebirths) * clickPowerMultiplier(clickPowerLevel);
}

// ---------- Глобальное событие ----------

export const GOLDEN_HOUR = {
	Name: "GOLDEN HOUR",
	/** Множитель всех кликов у всех игроков на сервере. */
	Multiplier: 2,
	/** Длительность в секундах. */
	Duration: 90,
} as const;
