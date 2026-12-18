// server/config/Codes.ts
// Промокоды. Лежат только на сервере: клиент их не видит и не может перебрать список.
// Ключи писать ЗАГЛАВНЫМИ буквами без пробелов (ввод игрока приводится к такому виду).

export interface CodeReward {
	Gems?: number;
	Shards?: number;
}

export const CODES: Record<string, CodeReward> = {
	WELCOME: { Gems: 5 },
	RELEASE: { Gems: 20 },
	CLICKER: { Shards: 75 },
	TEST: { Gems: 1e9, Shards: 1e9 },
};
