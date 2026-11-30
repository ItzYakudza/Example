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
	/** Сколько раз игрок кликнул (ручные и авто). Обновляется на клиенте раз в секунду, не на каждый клик. */
	ClickCount: number;
	/** Автокликер включён (работает, только если куплен апгрейд AutoClicker). */
	AutoClick: boolean;
	/** Уровни апгрейдов: Upgrades[UpgradeId] = уровень. */
	Upgrades: Record<string, number>;
	/** Выданные ачивки: Achievements[id] = true. */
	Achievements: Record<string, boolean>;
	/** Использованные коды: RedeemedCodes[КОД] = true. */
	RedeemedCodes: Record<string, boolean>;
	/** Unix-время, когда снова доступен бесплатный спин (0 = доступен сейчас). */
	NextFreeSpin: number;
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
};
