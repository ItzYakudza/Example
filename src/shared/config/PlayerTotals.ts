/** Mapping from persisted counters to cumulative lifetime totals. Positive deltas only are counted. */
export const PLAYER_TOTAL_SOURCES = {
	Clicks: "Clicks",
	Gems: "Gems",
} as const;

export type PlayerTotalKey = keyof typeof PLAYER_TOTAL_SOURCES;

export const DEFAULT_PLAYER_TOTALS: Record<PlayerTotalKey, number> = {
	Clicks: 0,
	Gems: 0,
};
