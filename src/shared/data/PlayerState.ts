export interface PlayerState {
	TotalClicks: string;
	TotalGems: string;
	OpenedEggs: number;
}

export const DEFAULT_PLAYER_STATE: PlayerState = {
	TotalClicks: "0",
	TotalGems: "0",
	OpenedEggs: 0,
};
