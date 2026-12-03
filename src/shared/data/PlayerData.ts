// shared/data/PlayerData.ts

/** Версия схемы. Меняешь структуру данных: подними число и допиши миграцию в Migrations.ts. */
export const DATA_VERSION = 1;

export interface PlayerData {
	Version: number;
	Playtime: number;
	Clicks: number;
	Gems: number;
	Rebirths: number;
	FirstJoin: number;
	ClickCount: number;
	AutoClick: boolean;
	Upgrades: Record<string, number>;
	Achievements: Record<string, boolean>;
	RedeemedCodes: Record<string, boolean>;
	/** Unix-время, когда снова доступен бесплатный спин (0 = доступен сейчас). */
	NextFreeSpin: number;
	/** Сколько критов сделано за всё время. */
	CritCount: number;
	/** Сколько спинов сделано за всё время. */
	SpinCount: number;
	/** Сколько дней подряд забирали ежедневную награду. */
	DailyStreak: number;
	/** Когда последний раз забирали ежедневную награду (os.time, 0 = никогда). */
	LastDaily: number;
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
	Version: DATA_VERSION,
	Playtime: 0,
	Clicks: 0,
	Gems: 0,
	Rebirths: 0,
	FirstJoin: 0,
	ClickCount: 0,
	AutoClick: false,
	Upgrades: {},
	Achievements: {},
	RedeemedCodes: {},
	NextFreeSpin: 0,
	CritCount: 0,
	SpinCount: 0,
	DailyStreak: 0,
	LastDaily: 0,
};
