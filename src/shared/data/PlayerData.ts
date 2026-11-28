// shared/data/PlayerData.ts
export interface TrainingStats {
	FistStrength: number;
	BodyToughness: number;
	MovementSpeed: number;
	JumpForce: number;
	PsychicPower: number;
}

export interface FlagHistory {
	TotalScore: number;
	TotalViolationCount: number;
	LastFlaggedAt: number;
	Log: Array<{ Reason: string; Score: number; Timestamp: number }>;
}

export interface PlayerData {
	Tokens: number;
	Playtime: number;
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
	Tokens: 1000,
	Playtime: 0,
};