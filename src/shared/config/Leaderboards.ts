/**
 * UserIds excluded from public leaderboards in production.
 * Studio ignores this list so test accounts can still be checked locally.
 */
export const LEADERBOARD_USER_ID_BLACKLIST: number[] = [
	// Add Roblox UserIds here, for example: 123456789,
];

export const LEADERBOARD_KEYS = ["TotalClicks", "TotalGems", "Rebirths", "OpenedEggs", "Playtime"] as const;
export type LeaderboardKey = (typeof LEADERBOARD_KEYS)[number];

export interface LeaderboardDefinition {
	Key: LeaderboardKey;
	Title: string;
	Color: Color3;
}

export const LEADERBOARDS: Record<LeaderboardKey, Omit<LeaderboardDefinition, "Key">> = {
	TotalClicks: { Title: "TOTAL CLICKS", Color: Color3.fromRGB(90, 190, 255) },
	TotalGems: { Title: "TOTAL GEMS", Color: Color3.fromRGB(75, 220, 235) },
	Rebirths: { Title: "REBIRTHS", Color: Color3.fromRGB(255, 190, 75) },
	OpenedEggs: { Title: "OPENED EGGS", Color: Color3.fromRGB(190, 125, 255) },
	Playtime: { Title: "PLAYTIME", Color: Color3.fromRGB(100, 225, 145) },
};

export const LEADERBOARD_DEFINITIONS: readonly LeaderboardDefinition[] = LEADERBOARD_KEYS.map(Key => ({
	Key,
	...LEADERBOARDS[Key],
}));
