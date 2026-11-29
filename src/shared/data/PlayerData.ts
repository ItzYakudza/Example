// shared/data/PlayerData.ts

/** Версия схемы. Меняешь структуру данных: подними число и допиши миграцию в Migrations.ts. */
export const DATA_VERSION = 1;

export interface PlayerData {
	Version: number;
	Playtime: number;
	Clicks: number;
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
	Version: DATA_VERSION,
	Playtime: 0,
	Clicks: 0,
};
