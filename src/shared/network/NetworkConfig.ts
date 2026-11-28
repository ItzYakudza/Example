// shared/network/NetworkConfig.ts
export const NETWORK_EVENTS = [
	"DataUpdate",
	"StateUpdate",
	"Click",
] as const;

export const NETWORK_FUNCTIONS = [
	"RequestDataSnapshot",
	"GetPlayerData",
] as const;

export type NetworkEvent = (typeof NETWORK_EVENTS)[number];
export type NetworkFunction = (typeof NETWORK_FUNCTIONS)[number];
