// shared/data/PlayerData.ts

/** Версия схемы. Меняешь структуру данных: подними число и допиши миграцию в Migrations.ts. */
export const DATA_VERSION = 1;

export interface PlayerData {
	Version: number;
	Playtime: number;
	Clicks: number;
	Gems: number;
	Rebirths: number;
	/** Unix-время первого входа (UTC, секунды). 0 = ещё не записано, ставит PlayerDataService при создании профиля. */
	FirstJoin: number;
    Coins: number;
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
	Version: DATA_VERSION,
	Playtime: 0,
	Clicks: 0,
	Gems: 0,
	Rebirths: 0,
	FirstJoin: 0,
    Coins: 0,
};
