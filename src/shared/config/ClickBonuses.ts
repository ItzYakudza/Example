// shared/config/ClickBonuses.ts
// Формулы бонусов клика: комбо, крит, находка гемов, сила автокликов. Базовые значения + прибавка от апгрейдов.
// Не импортирует другие конфиги, поэтому его можно брать и из Upgrades, и из Economy без циклов.

// ---------- Комбо: частые ручные клики наращивают множитель ----------

/** Сколько секунд между кликами комбо не сбрасывается (без апгрейдов). */
export const COMBO_BASE_WINDOW = 2;
/** Клики чаще этого интервала (сек) не наращивают комбо: автокликер и макросы не раскачают его. */
export const COMBO_MIN_GAP = 0.12;
/** После скольких засчитанных кликов комбо достигает максимума (без апгрейдов). */
export const COMBO_BASE_CAP = 400;
/** Прибавка к множителю на максимуме комбо (x1 + 1 = x2) без апгрейдов. */
export const COMBO_BASE_BONUS = 1;

/** Окно комбо, сек. Апгрейд Combo Keeper: +0.25 с за уровень. */
export function comboWindow(level: number): number {
	return COMBO_BASE_WINDOW + 0.25 * level;
}

/** Сколько кликов нужно до максимума. Апгрейд Combo Speed: -25 за уровень. */
export function comboCap(level: number): number {
	return COMBO_BASE_CAP - 25 * level;
}

/** Максимальная прибавка комбо. Апгрейд Combo Power: +0.2 за уровень. */
export function comboBonus(level: number): number {
	return COMBO_BASE_BONUS + 0.2 * level;
}

/** Множитель комбо: x1.00 на первом клике и до x(1 + bonus) на cap. */
export function comboMultiplier(combo: number, bonus = COMBO_BASE_BONUS, cap = COMBO_BASE_CAP): number {
	return 1 + math.min(math.max(combo - 1, 0), cap) * (bonus / cap);
}

/**
 * Следующее состояние комбо после клика. Общая функция для сервера и клиента, чтобы показ совпадал с расчётом.
 * Пауза дольше window сбрасывает комбо, слишком быстрый клик его не наращивает (но и не сбрасывает).
 */
export function advanceCombo(
	count: number,
	last: number,
	now: number,
	window = COMBO_BASE_WINDOW,
): LuaTuple<[count: number, last: number]> {
	const gap = now - last;
	if (count <= 0 || gap > window) return $tuple(1, now);
	if (gap < COMBO_MIN_GAP) return $tuple(count, last);
	return $tuple(count + 1, now);
}

// ---------- Крит ----------

/** Шанс крита ручного клика. Апгрейд Crit Chance: +1.5% за уровень. */
export function critChance(level: number): number {
	return 0.05 + 0.015 * level;
}

/** Множитель крита. Апгрейд Crit Power: +1 за уровень. */
export function critMultiplier(level: number): number {
	return 5 + level;
}

// ---------- Автоклики и находка гемов ----------

/** Множитель ценности автокликов. Апгрейд Auto Power: +15% за уровень. */
export function autoPowerMultiplier(level: number): number {
	return 1 + 0.15 * level;
}

/** Шанс найти гемы при ручном клике. Апгрейд Gem Finder: +0.05% за уровень. */
export function gemFindChance(level: number): number {
	return 0.0005 * level;
}

/** Сколько гемов в находке: растёт с ребертами (1 + 1 за каждые 10). */
export function gemFindAmount(rebirths: number): number {
	return 1 + math.floor(rebirths / 10);
}
