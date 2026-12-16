export const PLAYER_LEADERSTAT_KEYS = ["Clicks", "Rebirths", "Gems"] as const;
export type PlayerLeaderstatKey = (typeof PLAYER_LEADERSTAT_KEYS)[number];
export type AdminStat = PlayerLeaderstatKey;
