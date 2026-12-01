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
// Цена растёт в 2 раза за реберт, сила клика в 1.7 раза: каждый следующий реберт набирается
// чуть дольше предыдущего (~на 18%), но игра не упирается в стену.

const REBIRTH_BASE_COST = 500;
const REBIRTH_COST_GROWTH = 2;
const REBIRTH_POWER_GROWTH = 1.7;

/** Сколько кликов нужно, чтобы сделать следующий реберт (rebirths = сколько уже сделано). */
export function rebirthCost(rebirths: number): number {
	return math.min(REBIRTH_BASE_COST * REBIRTH_COST_GROWTH ** rebirths, FLOAT_GUARD);
}

/** Гемы за реберт (rebirths = сколько ребертов было ДО этого). */
export function rebirthGems(rebirths: number): number {
	return 5 + rebirths * 3;
}

/** Кнопки пакетного реберта: сколько ребертов можно сделать за раз. */
export const REBIRTH_OPTIONS: readonly number[] = [1, 2, 3, 5, 10, 25, 50, 100, 250, 500, 1000];

export function isRebirthOption(count: number): boolean {
	for (const option of REBIRTH_OPTIONS) {
		if (option === count) return true;
	}
	return false;
}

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

/** Множитель силы клика от ребертов: x1, x1.7, x2.89, … */
export function clickMultiplier(rebirths: number): number {
	return math.min(REBIRTH_POWER_GROWTH ** rebirths, FLOAT_GUARD);
}

/** Сколько кликов даёт один клик (без комбо, крита и события) при ребертах и уровне апгрейда ClickPower. */
export function clickAmount(rebirths: number, clickPowerLevel = 0): number {
	return clickMultiplier(rebirths) * clickPowerMultiplier(clickPowerLevel);
}

// ---------- Комбо: частые ручные клики наращивают множитель ----------

/** Сколько секунд между кликами комбо не сбрасывается. */
export const COMBO_WINDOW = 2;
/** Клики чаще этого интервала (сек) не наращивают комбо: автокликер и макросы не раскачают его. */
export const COMBO_MIN_GAP = 0.12;
/** После скольких засчитанных кликов комбо достигает максимума. */
export const COMBO_MAX = 400;
/** Прибавка к множителю на максимуме комбо (x1 + 1 = x2). */
export const COMBO_MAX_BONUS = 1;

/** Множитель комбо: x1.00 на первом клике, до x2.00 на COMBO_MAX. */
export function comboMultiplier(combo: number): number {
	return 1 + math.min(math.max(combo - 1, 0), COMBO_MAX) * (COMBO_MAX_BONUS / COMBO_MAX);
}

/**
 * Следующее состояние комбо после клика. Общая функция для сервера и клиента, чтобы показ совпадал с расчётом.
 * Пауза дольше COMBO_WINDOW сбрасывает комбо, слишком быстрый клик его не наращивает (но и не сбрасывает).
 */
export function advanceCombo(count: number, last: number, now: number): LuaTuple<[count: number, last: number]> {
	const gap = now - last;
	if (count <= 0 || gap > COMBO_WINDOW) return $tuple(1, now);
	if (gap < COMBO_MIN_GAP) return $tuple(count, last);
	return $tuple(count + 1, now);
}

// ---------- Крит ----------

export const CRIT_CHANCE = 0.05;
export const CRIT_MULTIPLIER = 5;

// ---------- Глобальное событие ----------

export const GOLDEN_HOUR = {
	Name: "GOLDEN HOUR",
	/** Множитель всех кликов у всех игроков на сервере. */
	Multiplier: 2,
	/** Длительность в секундах. */
	Duration: 90,
} as const;
