export type LeaderboardKey = "TotalClicks" | "TotalGems" | "Rebirths" | "OpenedEggs" | "Playtime";

export interface LeaderboardDefinition {
	Key: LeaderboardKey;
	Title: string;
	Color: Color3;
}

export const LEADERBOARD_DEFINITIONS: readonly LeaderboardDefinition[] = [
	{ Key: "TotalClicks", Title: "TOTAL CLICKS", Color: Color3.fromRGB(90, 190, 255) },
	{ Key: "TotalGems", Title: "TOTAL GEMS", Color: Color3.fromRGB(75, 220, 235) },
	{ Key: "Rebirths", Title: "REBIRTHS", Color: Color3.fromRGB(255, 190, 75) },
	{ Key: "OpenedEggs", Title: "OPENED EGGS", Color: Color3.fromRGB(190, 125, 255) },
	{ Key: "Playtime", Title: "PLAYTIME", Color: Color3.fromRGB(100, 225, 145) },
];

export const LEADERBOARDS: Record<LeaderboardKey, Omit<LeaderboardDefinition, "Key">> = {
	TotalClicks: { Title: "TOTAL CLICKS", Color: Color3.fromRGB(90, 190, 255) },
	TotalGems: { Title: "TOTAL GEMS", Color: Color3.fromRGB(75, 220, 235) },
	Rebirths: { Title: "REBIRTHS", Color: Color3.fromRGB(255, 190, 75) },
	OpenedEggs: { Title: "OPENED EGGS", Color: Color3.fromRGB(190, 125, 255) },
	Playtime: { Title: "PLAYTIME", Color: Color3.fromRGB(100, 225, 145) },
};
