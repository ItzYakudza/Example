// shared/config/ClickBonuses.ts
// Формулы критических ударов и поиска гемов.
// Не импортирует другие конфиги, поэтому его можно брать и из Upgrades, и из Economy без циклов.

export function critChance(level: number): number { return 0.05 + 0.015 * level; }
export function critMultiplier(level: number): number { return 5 + level; }
export function gemFindChance(level: number): number { return 0.0005 * level; }

/** Gem Finder reward grows logarithmically with rebirths to avoid runaway gem income. */
export function gemFindAmount(rebirths: number): number {
 return 1 + math.floor(1.5 * math.log10(rebirths + 1));
}
