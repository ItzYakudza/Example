// shared/config/Achievements.ts
// Ачивки: выдаются автоматически на сервере, когда статистика достигла цели.

import { PlayerData } from "shared/data/PlayerData";
import { totalMaxLevels } from "shared/config/Upgrades";

export type AchievementStat =
	| "ClickCount"
	| "Rebirths"
	| "Playtime"
	| "UpgradeLevels"
	| "CodesRedeemed"
	| "CritCount"
	| "SpinCount"
	| "Gems"
	| "Clicks";

export interface AchievementDef {
	Id: string;
	Name: string;
	Description: string;
	Stat: AchievementStat;
	Target: number;
	/** Награда в гемах. */
	Gems: number;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
	{ Id: "clicks_100", Name: "Warm-up", Description: "Click 100 times", Stat: "ClickCount", Target: 100, Gems: 5 },
	{ Id: "clicks_1k", Name: "Clicker", Description: "Click 1,000 times", Stat: "ClickCount", Target: 1000, Gems: 10 },
	{ Id: "clicks_5k", Name: "Finger Workout", Description: "Click 5,000 times", Stat: "ClickCount", Target: 5000, Gems: 15 },
	{ Id: "clicks_10k", Name: "Click Addict", Description: "Click 10,000 times", Stat: "ClickCount", Target: 10000, Gems: 20 },
	{ Id: "clicks_50k", Name: "Tireless", Description: "Click 50,000 times", Stat: "ClickCount", Target: 50000, Gems: 35 },
	{ Id: "clicks_100k", Name: "Click Machine", Description: "Click 100,000 times", Stat: "ClickCount", Target: 100000, Gems: 50 },
	{ Id: "clicks_500k", Name: "Carpal Tunnel", Description: "Click 500,000 times", Stat: "ClickCount", Target: 500000, Gems: 90 },
	{ Id: "clicks_1m", Name: "Click Legend", Description: "Click 1,000,000 times", Stat: "ClickCount", Target: 1000000, Gems: 150 },
	{ Id: "clicks_10m", Name: "Click God", Description: "Click 10,000,000 times", Stat: "ClickCount", Target: 10000000, Gems: 400 },

	{ Id: "rebirth_1", Name: "Reborn", Description: "Rebirth for the first time", Stat: "Rebirths", Target: 1, Gems: 10 },
	{ Id: "rebirth_5", Name: "Phoenix", Description: "Reach 5 rebirths", Stat: "Rebirths", Target: 5, Gems: 20 },
	{ Id: "rebirth_10", Name: "Eternal", Description: "Reach 10 rebirths", Stat: "Rebirths", Target: 10, Gems: 35 },
	{ Id: "rebirth_25", Name: "Legend", Description: "Reach 25 rebirths", Stat: "Rebirths", Target: 25, Gems: 60 },
	{ Id: "rebirth_50", Name: "Immortal", Description: "Reach 50 rebirths", Stat: "Rebirths", Target: 50, Gems: 120 },
	{ Id: "rebirth_100", Name: "Beyond Time", Description: "Reach 100 rebirths", Stat: "Rebirths", Target: 100, Gems: 250 },
	{ Id: "rebirth_250", Name: "Cycle Breaker", Description: "Reach 250 rebirths", Stat: "Rebirths", Target: 250, Gems: 600 },
	{ Id: "rebirth_500", Name: "Eternity", Description: "Reach 500 rebirths", Stat: "Rebirths", Target: 500, Gems: 1200 },
	{ Id: "rebirth_1000", Name: "Infinite Loop", Description: "Reach 1,000 rebirths", Stat: "Rebirths", Target: 1000, Gems: 3000 },

	{ Id: "play_10m", Name: "Getting Comfy", Description: "Play for 10 minutes", Stat: "Playtime", Target: 600, Gems: 5 },
	{ Id: "play_1h", Name: "Regular", Description: "Play for 1 hour", Stat: "Playtime", Target: 3600, Gems: 15 },
	{ Id: "play_5h", Name: "Dedicated", Description: "Play for 5 hours", Stat: "Playtime", Target: 18000, Gems: 40 },
	{ Id: "play_24h", Name: "No Life", Description: "Play for 24 hours", Stat: "Playtime", Target: 86400, Gems: 150 },

	{ Id: "upgrade_1", Name: "Shopper", Description: "Buy your first upgrade", Stat: "UpgradeLevels", Target: 1, Gems: 5 },
	{ Id: "upgrade_10", Name: "Collector", Description: "Buy 10 upgrade levels", Stat: "UpgradeLevels", Target: 10, Gems: 15 },
	{ Id: "upgrade_25", Name: "Investor", Description: "Buy 25 upgrade levels", Stat: "UpgradeLevels", Target: 25, Gems: 30 },
	{ Id: "upgrade_50", Name: "Tycoon", Description: "Buy 50 upgrade levels", Stat: "UpgradeLevels", Target: 50, Gems: 80 },
	{ Id: "upgrade_100", Name: "Mogul", Description: "Buy 100 upgrade levels", Stat: "UpgradeLevels", Target: 100, Gems: 200 },

	{ Id: "crit_1", Name: "Lucky Strike", Description: "Land a critical hit", Stat: "CritCount", Target: 1, Gems: 5 },
	{ Id: "crit_50", Name: "Sharpshooter", Description: "Land 50 critical hits", Stat: "CritCount", Target: 50, Gems: 20 },
	{ Id: "crit_500", Name: "Assassin", Description: "Land 500 critical hits", Stat: "CritCount", Target: 500, Gems: 60 },
	{ Id: "crit_5000", Name: "Executioner", Description: "Land 5,000 critical hits", Stat: "CritCount", Target: 5000, Gems: 200 },

	{ Id: "spin_1", Name: "Try Your Luck", Description: "Spin the wheel once", Stat: "SpinCount", Target: 1, Gems: 5 },
	{ Id: "spin_10", Name: "Gambler", Description: "Spin the wheel 10 times", Stat: "SpinCount", Target: 10, Gems: 25 },
	{ Id: "spin_50", Name: "High Roller", Description: "Spin the wheel 50 times", Stat: "SpinCount", Target: 50, Gems: 100 },

	{ Id: "gems_500", Name: "Gem Hoarder", Description: "Hold 500 gems at once", Stat: "Gems", Target: 500, Gems: 25 },
	{ Id: "gems_10k", Name: "Gem Dragon", Description: "Hold 10,000 gems at once", Stat: "Gems", Target: 10000, Gems: 150 },

	{ Id: "hold_1m", Name: "Millionaire", Description: "Hold 1,000,000 clicks at once", Stat: "Clicks", Target: 1000000, Gems: 60 },
	{ Id: "hold_1b", Name: "Billionaire", Description: "Hold 1,000,000,000 clicks at once", Stat: "Clicks", Target: 1000000000, Gems: 300 },

	{ Id: "code_1", Name: "Code Breaker", Description: "Redeem a code", Stat: "CodesRedeemed", Target: 1, Gems: 10 },
	{ Id: "upgrade_all", Name: "Perfectionist", Description: "Max out every upgrade", Stat: "UpgradeLevels", Target: totalMaxLevels(), Gems: 500 },
];

function countEntries(record: Record<string, unknown>): number {
	let total = 0;
	for (const [, value] of pairs(record)) {
		if (value !== undefined && value !== false) total++;
	}
	return total;
}

/**
 * Путь в данных, от которого зависит статистика.
 * Нужен UI, чтобы подписаться на конкретное поле и не пересчитывать строку
 * достижения при любом другом изменении профиля.
 */
export function pathForStat(stat: AchievementStat): (string | number)[] {
	if (stat === "UpgradeLevels") return ["Upgrades"];
	if (stat === "CodesRedeemed") return ["RedeemedCodes"];
	return [stat];
}

/** Текущее значение статистики игрока для ачивок. */
export function readStat(data: PlayerData, stat: AchievementStat): number {
	if (stat === "ClickCount") return data.ClickCount;
	if (stat === "Rebirths") return data.Rebirths;
	if (stat === "Playtime") return data.Playtime;
	if (stat === "CritCount") return data.CritCount;
	if (stat === "SpinCount") return data.SpinCount;
	if (stat === "Gems") return data.Gems;
	if (stat === "Clicks") return data.Clicks;
	if (stat === "CodesRedeemed") return countEntries(data.RedeemedCodes);

	// UpgradeLevels: сумма уровней всех апгрейдов
	let levels = 0;
	for (const [, level] of pairs(data.Upgrades)) {
		levels += level;
	}
	return levels;
}
