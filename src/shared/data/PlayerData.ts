// shared/data/PlayerData.ts

export interface PlayerData {
	Playtime: number;
	Clicks: number;
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
	Playtime: 0,
	Clicks: 0,
};