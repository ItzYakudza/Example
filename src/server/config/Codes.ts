// server/config/Codes.ts
// Промокоды. Лежат только на сервере: клиент их не видит и не может перебрать список.
// Ключи писать ЗАГЛАВНЫМИ буквами без пробелов (ввод игрока приводится к такому виду).

export interface CodeReward {
	Gems?: number;
	Clicks?: number;
}

export const CODES: Record<string, CodeReward> = {
	WELCOME: { Gems: 25 },
	RELEASE: { Gems: 100 },
	CLICKER: { Clicks: 5000 },
	TEST: { Gems: 1e9, Clicks: 1e9 },
};
