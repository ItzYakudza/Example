import type { Role } from "shared/config/Arena";

export interface FighterView {
	Id: string;
	PetId: string;
	Role: Role;
	Level: number;
	Health: number;
	MaxHealth: number;
	Energy: number;
	Dps: number;
}

export interface BattleView {
	NextRetryPower: number;
	Wave: number;
	Health: number;
	MaxHealth: number;
	Damage: number;
	Dps: number;
	Remaining: number;
	StrikeIn: number;
	Team: FighterView[];
	Defeat: string;
	Buff: string;
}

export interface ArenaScene {
	UserId: number;
	Center: Vector3;
	Wave: number;
	Enemies: number[];
	MaxHealth: number;
	KnockedOut: number[];
	Orb?: { Kind: "Heal" | "Damage"; Position: Vector3 };
}

/** Per-session state shared by the server and owning client. Never persisted. */
export interface PlayerState {
	Battle?: BattleView;
	NextRoll: number;
	ServerLuckUntil: number;
}

export const DEFAULT_PLAYER_STATE: PlayerState = {
	NextRoll: 0,
	ServerLuckUntil: 0,
};
