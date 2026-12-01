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

/**
 * Цена пакета: сумма цен каждого реберта по очереди, поэтому x5 стоит заметно больше пяти x1
 * (каждый следующий реберт дороже предыдущего).
 */
export function rebirthBatchCost(rebirths: number, count: number): number {
	let total = 0;
	for (let i = 0; i < count; i++) total += rebirthCost(rebirths + i);
	return math.min(total, FLOAT_GUARD);
}

/** Гемы за пакет ребертов (gemBoostLevel = уровень апгрейда GemBoost). */
export function rebirthBatchGems(rebirths: number, count: number, gemBoostLevel = 0): number {
	let total = 0;
	for (let i = 0; i < count; i++) total += rebirthGems(rebirths + i);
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
