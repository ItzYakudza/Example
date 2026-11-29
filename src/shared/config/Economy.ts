// shared/config/Economy.ts
// Баланс игры в одном месте: сервер по этим формулам считает, клиент по ним же показывает цифры.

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

/** Множитель силы клика от ребертов: x1.0, x1.5, x2.0, … */
export function clickMultiplier(rebirths: number): number {
	return 1 + rebirths * 0.5;
}

/** Сколько кликов даёт один клик при текущем счёте и ребертах. */
export function clickAmount(clicks: number, rebirths: number): number {
	return (1 + clicks * 0.05) * clickMultiplier(rebirths);
}
