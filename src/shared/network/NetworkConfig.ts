// shared/network/NetworkConfig.ts
export const NETWORK_EVENTS = [
	"DataUpdate",
	"StateUpdate",
	"ClientReady",
	// ... остальные
] as const;

export const NETWORK_FUNCTIONS = [
	"ServerReady",
	"GetPlayerData",
	// ...
] as const;

export type NetworkEvent = (typeof NETWORK_EVENTS)[number];
export type NetworkFunction = (typeof NETWORK_FUNCTIONS)[number];