// shared/config/ClickBonuses.ts
// Формулы бонусов клика: комбо, крит, находка гемов, сила автокликов. Базовые значения + прибавка от апгрейдов.
// Не импортирует другие конфиги, поэтому его можно брать и из Upgrades, и из Economy без циклов.

export const COMBO_BASE_WINDOW = 2;
export const COMBO_MIN_GAP = 0.12;
export const COMBO_BASE_CAP = 400;
export const COMBO_BASE_BONUS = 1;

export function comboWindow(level: number): number { return COMBO_BASE_WINDOW + 0.25 * level; }
export function comboCap(level: number): number { return COMBO_BASE_CAP - 25 * level; }
export function comboBonus(level: number): number { return COMBO_BASE_BONUS + 0.2 * level; }
export function comboMultiplier(combo: number, bonus = COMBO_BASE_BONUS, cap = COMBO_BASE_CAP): number {
 return 1 + math.min(math.max(combo - 1, 0), cap) * (bonus / cap);
}

export function advanceCombo(count: number, last: number, now: number, window = COMBO_BASE_WINDOW, added = 1): LuaTuple<[count: number, last: number]> {
 const gap = now - last;
 if (count <= 0 || gap > window) return $tuple(added, now);
 if (gap < COMBO_MIN_GAP) return $tuple(count, last);
 return $tuple(count + added, now);
}

export function critChance(level: number): number { return 0.05 + 0.015 * level; }
export function critMultiplier(level: number): number { return 5 + level; }
export function gemFindChance(level: number): number { return 0.0005 * level; }

/** Gem Finder reward grows logarithmically with rebirths to avoid runaway gem income. */
export function gemFindAmount(rebirths: number): number {
 return 1 + math.floor(1.5 * math.log10(rebirths + 1));
}
