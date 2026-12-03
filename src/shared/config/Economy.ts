// shared/config/Economy.ts
// Баланс игры в одном месте: сервер по этим формулам считает, клиент по ним же показывает цифры.

import { clickPowerMultiplier, gemMultiplier } from "shared/config/Upgrades";

/**
 * Техническая защита, а не игровой лимит: число типа double переполняется в inf около 1e308,
 * а DataStore не умеет сохранять inf/NaN (профиль перестал бы сохраняться).
 * До 1e300 играть не дойти: игровых потолков по кликам и ребертам нет.
 */
export const FLOAT_GUARD = 1e300;

// ---------- Реберты ----------
// Сила клика растёт примерно линейно (+0.5 за реберт) и ещё x1.2 за каждые 25 ребертов («вехи»).
// Цена реберта = сила клика x «кликов на реберт», где «кликов на реберт» растёт линейно: 400 -> 1400 на 10-м ->
// 10 400 на сотом. Время реберта растёт плавно, а числа остаются читаемыми: ~1e8 на тысячном ребёрте, а не 1e300.

const REBIRTH_BASE_CLICKS = 400;
/** Каждые сколько ребертов даётся веха. */
export const MILESTONE_EVERY = 25;
const MILESTONE_BONUS = 1.2;

/** Сколько кликов нужно, чтобы сделать следующий реберт (rebirths = сколько уже сделано). */
export function rebirthCost(rebirths: number): number {
	const clicksPerRebirth = REBIRTH_BASE_CLICKS * (1 + rebirths / 4);
	return math.min(math.floor(clicksPerRebirth * clickMultiplier(rebirths)), FLOAT_GUARD);
}

/** Гемы за реберт (rebirths = сколько ребертов было ДО этого). */
export function rebirthGems(rebirths: number): number {
	return 5 + rebirths * 3 + math.floor(rebirths / MILESTONE_EVERY) * 25;
}

export { REBIRTH_OPTIONS, isRebirthOption } from "shared/config/RebirthOptions";

function sumSq(a: number, b: number): number {
	// sum_{r=a}^{b} r^2
	return (b * (b + 1) * (2 * b + 1) - (a - 1) * a * (2 * a - 1)) / 6;
}
function sumLin(a: number, b: number): number {
	return (b * (b + 1) - (a - 1) * a) / 2;
}
function sumPoly(a: number, b: number): number {
	// sum (r^2 + 6r + 8)
	if (b < a) return 0;
	const n = b - a + 1;
	return sumSq(a, b) + 6 * sumLin(a, b) + 8 * n;
}

export function rebirthBatchCost(rebirths: number, count: number): number {
	if (count <= 0) return 0;

	let total = 0;
	let i = 0;
	while (i < count) {
		const r = rebirths + i;
		const m = math.floor(r / 25);
		const nextBound = (m + 1) * 25;
		const run = math.min(count - i, nextBound - r);
		const a = r;
		const b = r + run - 1;

		const mult = 50 * (1.2 ** m);
		total += mult * sumPoly(a, b);

		i += run;
	}

	return math.min(math.floor(total), FLOAT_GUARD);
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
	return math.min((1 + rebirths * 0.5) * MILESTONE_BONUS ** milestones, FLOAT_GUARD);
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
