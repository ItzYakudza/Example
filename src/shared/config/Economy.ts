// shared/config/Economy.ts
// Баланс игры в одном месте: сервер по этим формулам считает, клиент по ним же показывает цифры.

import { clickPowerMultiplier, gemMultiplier } from "shared/config/Upgrades";

/**
 * Верхняя граница Clicks. Рост экспоненциальный, и без границы число уходит в inf,
 * а DataStore не умеет сохранять inf/NaN (профиль перестанет сохраняться).
 * 1e30 укладывается в суффиксы formatCompact (до 1e33).
 */
export const MAX_CLICKS = 1e30;

/** Максимум ребертов: цена последнего (1000 * 5^30 ≈ 9.3e20) должна укладываться в MAX_CLICKS. */
export const MAX_REBIRTHS = 30;

const REBIRTH_BASE_COST = 1000;
const REBIRTH_COST_GROWTH = 5;

/** Сколько кликов нужно, чтобы сделать следующий реберт (rebirths = сколько уже сделано). */
export function rebirthCost(rebirths: number): number {
	return REBIRTH_BASE_COST * REBIRTH_COST_GROWTH ** rebirths;
}

/** Гемы за реберт (rebirths = сколько ребертов было ДО этого). */
export function rebirthGems(rebirths: number): number {
	return 5 + rebirths * 2;
}

/** Кнопки пакетного реберта: сколько ребертов можно сделать за раз. */
export const REBIRTH_OPTIONS: readonly number[] = [1, 2, 3, 5, 10, 25];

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
	return total;
}

/** Гемы за пакет ребертов (gemBoostLevel = уровень апгрейда GemBoost). */
export function rebirthBatchGems(rebirths: number, count: number, gemBoostLevel = 0): number {
	let total = 0;
	for (let i = 0; i < count; i++) total += rebirthGems(rebirths + i);
	return math.floor(total * gemMultiplier(gemBoostLevel));
}

/** Множитель силы клика от ребертов: x1.0, x1.5, x2.0, … */
export function clickMultiplier(rebirths: number): number {
	return 1 + rebirths * 0.5;
}

/** Сколько кликов даёт один клик при текущем счёте, ребертах и уровне апгрейда ClickPower. */
export function clickAmount(clicks: number, rebirths: number, clickPowerLevel = 0): number {
	return (1 + clicks * 0.05) * clickMultiplier(rebirths) * clickPowerMultiplier(clickPowerLevel);
}
