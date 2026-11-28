// shared/network/NetworkConfig.ts
export const NETWORK_EVENTS = [
	"DataUpdate",
	"StateUpdate",
	// Только для тестов (обработчики подключаются лишь в Studio)
	"TestPing",
	"TestPong",
	"TestAction",
] as const;

export const NETWORK_FUNCTIONS = [
	/** Клиент запрашивает снимок своих данных/состояния после готовности. */
	"RequestDataSnapshot",
	/** Данные другого игрока (онлайн/оффлайн). */
	"GetPlayerData",
] as const;

export type NetworkEvent = (typeof NETWORK_EVENTS)[number];
export type NetworkFunction = (typeof NETWORK_FUNCTIONS)[number];
