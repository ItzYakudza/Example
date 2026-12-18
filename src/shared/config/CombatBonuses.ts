/** Multipliers shared by the combat simulation, upgrade tree and roll service. */
export const UPGRADE_PERCENT = {
	RollSpeed: 10,
	Luck: 10,
	ShardBonus: 15,
	TeamPower: 12,
	GemBoost: 10,
} as const;

export function upgradeFactor(id: keyof typeof UPGRADE_PERCENT, level: number): number {
	return 1 + UPGRADE_PERCENT[id] * level / 100;
}

export function gemMultiplier(level: number): number {
	return upgradeFactor("GemBoost", level);
}

export function critChance(level: number): number { return 0.05 + 0.015 * level; }
export function critMultiplier(level: number): number { return 1.6 + level * 0.2; }
