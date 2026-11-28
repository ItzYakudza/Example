// shared/network/NetworkConfig.ts
export const NETWORK_EVENTS = [
	"DataUpdate",
	"StateUpdate",
	"ClientReady",
	// Только для тестов (обработчики подключаются лишь в Studio, см. shared/tests)
	"TestPing",
	"TestPong",
	"TestAction",
] as const;

export const NETWORK_FUNCTIONS = [
	"ServerReady",
	"GetPlayerData",
] as const;

export type NetworkEvent = (typeof NETWORK_EVENTS)[number];
export type NetworkFunction = (typeof NETWORK_FUNCTIONS)[number];