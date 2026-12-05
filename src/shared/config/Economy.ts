// shared/config/Economy.ts
// Баланс игры в одном месте: сервер по этим формулам считает, клиент по ним же показывает цифры.

import { clickPowerMultiplier, gemMultiplier } from "shared/config/Upgrades";

// ---------- Реберты ----------
// Сила клика растёт примерно линейно (+0.5 за реберт) и ещё x1.2 за каждые 25 ребертов («вехи»).
// Цена реберта = сила клика x «кликов на реберт», где «кликов на реберт» растёт линейно: 400 -> 1400 на 10-м ->
// 10 400 на сотом. Время реберта растёт плавно, а числа остаются читаемыми: ~1e8 на тысячном ребёрте, а не 1e300.

const REBIRTH_BASE_CLICKS = 400;
/** Каждые сколько ребертов даётся веха. */
export const MILESTONE_EVERY = 25;
const MILESTONE_BONUS = 1.2;

/** Цена одного следующего реберта. Растёт линейно и не зависит от множителя силы клика. */
export function rebirthCost(rebirths: number): number {
	return math.floor(REBIRTH_BASE_CLICKS + 150 * rebirths);
}

/** Гемы за реберт (rebirths = сколько ребертов было ДО этого). */
export function rebirthGems(rebirths: number): number {
	return 5 + rebirths * 3 + math.floor(rebirths / MILESTONE_EVERY) * 25;
}

export { REBIRTH_OPTIONS, isRebirthOption } from "shared/config/RebirthOptions";

export function rebirthBatchCost(rebirths: number, count: number): number {
	if (count <= 0) return 0;

	// Сумма цен 400 + 150r для r = rebirths .. rebirths + count - 1.
	const n = count;
	const sumRebirths = (n * (2 * rebirths + n - 1)) / 2;
	return math.floor(REBIRTH_BASE_CLICKS * n + 150 * sumRebirths);
}

function sumFloorDiv25(start: number, n: number): number {
	// сумма floor((start+i)/25) для i = 0..n-1
	// идём только по границам вех → O(число вех), не O(n)
	let total = 0;
	let i = 0;
	while (i < n) {
		const cur = start + i;
		const m = math.floor(cur / 25);
		const nextBound = (m + 1) * 25;
		const run = math.min(n - i, nextBound - cur);
		total += m * run;
		i += run;
	}
	return total;
}

export function rebirthBatchGems(rebirths: number, count: number, gemBoostLevel = 0): number {
	if (count <= 0) return 0;
	const n = count;
	const r = rebirths;
	const base = 5 * n + 3 * n * r + (3 * n * (n - 1)) / 2;
	const floors = sumFloorDiv25(r, n);
	const total = base + 25 * floors;
	return math.floor(total * gemMultiplier(gemBoostLevel));
}

// ---------- Клики ----------

/** Множитель силы клика от ребертов: x1, x1.5, x2, … плюс x1.2 за каждые 25 ребертов. */
export function clickMultiplier(rebirths: number): number {
	const milestones = math.floor(rebirths / MILESTONE_EVERY);
	return (1 + rebirths * 0.5) * MILESTONE_BONUS ** milestones;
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
