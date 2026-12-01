import { totalMaxLevels } from "shared/config/Upgrades";
// shared/config/Achievements.ts
// Ачивки: выдаются автоматически на сервере, когда статистика достигла цели.

import { PlayerData } from "shared/data/PlayerData";

export type AchievementStat = "ClickCount" | "Rebirths" | "Playtime" | "UpgradeLevels" | "CodesRedeemed";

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
	{ Id: "clicks_10k", Name: "Click Addict", Description: "Click 10,000 times", Stat: "ClickCount", Target: 10000, Gems: 20 },
	{ Id: "clicks_100k", Name: "Click Machine", Description: "Click 100,000 times", Stat: "ClickCount", Target: 100000, Gems: 40 },

	{ Id: "clicks_1m", Name: "Click Legend", Description: "Click 1,000,000 times", Stat: "ClickCount", Target: 1000000, Gems: 80 },

	{ Id: "rebirth_1", Name: "Reborn", Description: "Rebirth for the first time", Stat: "Rebirths", Target: 1, Gems: 10 },
	{ Id: "rebirth_5", Name: "Phoenix", Description: "Reach 5 rebirths", Stat: "Rebirths", Target: 5, Gems: 20 },
	{ Id: "rebirth_10", Name: "Eternal", Description: "Reach 10 rebirths", Stat: "Rebirths", Target: 10, Gems: 35 },
	{ Id: "rebirth_25", Name: "Legend", Description: "Reach 25 rebirths", Stat: "Rebirths", Target: 25, Gems: 60 },

	{ Id: "rebirth_50", Name: "Immortal", Description: "Reach 50 rebirths", Stat: "Rebirths", Target: 50, Gems: 120 },
	{ Id: "rebirth_100", Name: "Beyond Time", Description: "Reach 100 rebirths", Stat: "Rebirths", Target: 100, Gems: 250 },

	{ Id: "play_10m", Name: "Getting Comfy", Description: "Play for 10 minutes", Stat: "Playtime", Target: 600, Gems: 5 },
	{ Id: "play_1h", Name: "Regular", Description: "Play for 1 hour", Stat: "Playtime", Target: 3600, Gems: 15 },
	{ Id: "play_5h", Name: "Dedicated", Description: "Play for 5 hours", Stat: "Playtime", Target: 18000, Gems: 40 },

	{ Id: "upgrade_1", Name: "Shopper", Description: "Buy your first upgrade", Stat: "UpgradeLevels", Target: 1, Gems: 5 },
	{ Id: "upgrade_10", Name: "Collector", Description: "Buy 10 upgrade levels", Stat: "UpgradeLevels", Target: 10, Gems: 15 },
	{ Id: "upgrade_25", Name: "Perfectionist", Description: "Max out every upgrade", Stat: "UpgradeLevels", Target: totalMaxLevels(), Gems: 50 },

	{ Id: "code_1", Name: "Code Breaker", Description: "Redeem a code", Stat: "CodesRedeemed", Target: 1, Gems: 10 },
];

function countEntries(record: Record<string, unknown>): number {
	let total = 0;
	for (const [, value] of pairs(record)) {
		if (value !== undefined && value !== false) total++;
	}
	return total;
}

/** Текущее значение статистики игрока для ачивок. */
export function readStat(data: PlayerData, stat: AchievementStat): number {
	if (stat === "ClickCount") return data.ClickCount;
	if (stat === "Rebirths") return data.Rebirths;
	if (stat === "Playtime") return data.Playtime;
	if (stat === "CodesRedeemed") return countEntries(data.RedeemedCodes);

	// UpgradeLevels: сумма уровней всех апгрейдов
	let levels = 0;
	for (const [, level] of pairs(data.Upgrades)) {
		levels += level;
	}
	return levels;
}
