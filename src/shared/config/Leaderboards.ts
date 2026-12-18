/**
 * UserIds excluded from public leaderboards in production.
 * Studio ignores this list so test accounts can still be checked locally.
 */
export const LEADERBOARD_USER_ID_BLACKLIST: number[] = [
	3057186705,
	2578040827
];

export const GLOBAL_BOARD_KEYS = ["MaxWave", "TotalGems", "Rebirths", "Rolls", "Playtime"] as const;
export type GlobalBoardKey = (typeof GLOBAL_BOARD_KEYS)[number];
export const SERVER_BOARDS = [
	{ Key: "ServerWave", Stat: "MaxWave" },
	{ Key: "ServerRebirths", Stat: "Rebirths" },
] as const;
export const LEADERBOARD_KEYS = [...GLOBAL_BOARD_KEYS, ...SERVER_BOARDS.map(board => board.Key)] as const;
export type LeaderboardKey = (typeof LEADERBOARD_KEYS)[number];

export interface LeaderboardDefinition {
	Key: LeaderboardKey;
	Title: string;
	Color: Color3;
}

export const LEADERBOARDS: Record<LeaderboardKey, Omit<LeaderboardDefinition, "Key">> = {
	ServerWave: { Title: "SERVER  •  WAVE", Color: Color3.fromRGB(100, 253, 207) },
	ServerRebirths: { Title: "SERVER  •  REBIRTHS", Color: Color3.fromRGB(255, 212, 100) },
	MaxWave: { Title: "GLOBAL  •  WAVE", Color: Color3.fromRGB(90, 190, 255) },
	TotalGems: { Title: "TOTAL GEMS", Color: Color3.fromRGB(75, 220, 235) },
	Rebirths: { Title: "GLOBAL  •  REBIRTHS", Color: Color3.fromRGB(255, 190, 75) },
	Rolls: { Title: "PETS ROLLED", Color: Color3.fromRGB(190, 125, 255) },
	Playtime: { Title: "PLAYTIME", Color: Color3.fromRGB(100, 225, 145) },
};

export const LEADERBOARD_DEFINITIONS: readonly LeaderboardDefinition[] = LEADERBOARD_KEYS.map(Key => ({
	Key,
	...LEADERBOARDS[Key],
}));
