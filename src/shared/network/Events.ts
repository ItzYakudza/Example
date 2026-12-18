import type { PlayerData, Potion } from "shared/data/PlayerData";
import type { PetRecord } from "shared/data/PetStacks";
import { isGraphicsMode } from "shared/config/Settings";
import type { GraphicsMode, HidePets, KeepRarity } from "shared/config/Settings";
import type { PetVariant } from "shared/config/Pets";
import type { LeaderboardKey } from "shared/config/Leaderboards";
import { isGamePassId, TOKEN_PERKS } from "shared/config/Monetization";
import type { GamePassId } from "shared/config/Monetization";
import type { AdminStat } from "shared/config/PlayerStats";
import { isUpgradeCategoryId } from "shared/config/UpgradeTree";
import type { ArenaScene } from "shared/data/PlayerState";
import { POTIONS } from "shared/config/Arena";
import { PET_RARITY_ORDER } from "shared/config/Pets";
import { RateLimit } from "shared/utils/RateLimiter";
import { DataAction, StateAction } from "./Actions";

export interface PetVisualSnapshot { UserId: number; Username: string; Pets: PetRecord[]; }
export type { LeaderboardKey } from "shared/config/Leaderboards";
export interface LeaderboardEntry { Name: string; Value: string; }
export type LeaderboardSnapshot = Record<LeaderboardKey, LeaderboardEntry[]>;
export type { AdminStat } from "shared/config/PlayerStats";
export type AdminGamePass = GamePassId;
export interface AdminResult { Success: boolean; Message: string; }
export interface AdminPlayerInfo { UserId: number; Name: string; DisplayName: string; IsOnline: boolean; Role: "Owner" | "Admin" | "Player"; Shards: number; Rebirths: number; Gems: number; MatchRank?: number; }

export interface ClientEvents {
	ArenaUpdate: [scene: ArenaScene];
	RollResult: [pets: PetRecord[], kept: number];
	ShardDrop: [amount: number];
	DataUpdate: [action: DataAction];
	StateUpdate: [action: StateAction];
	PetVisualsUpdate: [userId: number, username: string, pets: PetRecord[]];
	PetNotice: [message: string];
	Announce: [adminName: string, message: string];
	LeaderboardsUpdate: [key: LeaderboardKey, entries: LeaderboardEntry[]];
}

export interface ServerEvents {
	Roll: [];
	Strike: [];
	RetryWave: [];
	LevelPet: [id: string, count: 1 | 5];
	UseSkill: [id: string];
	FusePets: [stackId: string];
	UsePotion: [kind: Potion];
	UnlockPerk: [id: string];
	CompleteTutorial: [];
	Rebirth: [count: number];
	BuyUpgrade: [id: string];
	UnlockUpgradeCategory: [id: string];
	SetAuto: [enabled: boolean];
	SetAutoRebirth: [enabled: boolean];
	SetSoundSettings: [enabled: boolean, sfxVolume: number, musicVolume: number];
	SetKeepRarity: [rarity: KeepRarity];
	SetHidePets: [mode: HidePets];
	SetGraphicsMode: [mode: GraphicsMode];
	SetPetEquipped: [petInstanceId: string, equipped: boolean];
	SetPetLocked: [petInstanceId: string, locked: boolean];
	SetPetStackLocked: [stackId: string, locked: boolean];
	DeletePets: [petInstanceIds: string[]];
	DeleteUnequippedPets: [];
	EquipBestPets: [];
	UnequipAllPets: [];
}

export interface RedeemResult { Success: boolean; Message: string; }
export interface DailyResult { Success: boolean; Message: string; }
export interface FunctionDef<A extends unknown[], R> { Args: A; Return: R; }

export interface QuestClaimResult { Success: boolean; Message: string; }
export interface Functions {
	RequestDataSnapshot: FunctionDef<[], boolean>;
	GetLeaderboards: FunctionDef<[], LeaderboardSnapshot>;
	GetPlayerData: FunctionDef<[userId: number], PlayerData | undefined>;
	RequestArenas: FunctionDef<[], ArenaScene[]>;
	RequestPetVisuals: FunctionDef<[], PetVisualSnapshot[]>;
	GetPetExist: FunctionDef<[petId: string, variant: PetVariant, shiny: boolean], number | undefined>;
	RedeemCode: FunctionDef<[code: string], RedeemResult | undefined>;
	ClaimDaily: FunctionDef<[], DailyResult | undefined>;
	ClaimQuest: FunctionDef<[questId: string], QuestClaimResult | undefined>;
	SearchAdminPlayers: FunctionDef<[query: string], AdminPlayerInfo[] | undefined>;
	AdminSetStat: FunctionDef<[userId: number, stat: AdminStat, value: number], AdminResult | undefined>;
	AdminResetData: FunctionDef<[userId: number], AdminResult | undefined>;
	AdminGrantGamePass: FunctionDef<[userId: number, passId: AdminGamePass], AdminResult | undefined>;
	AdminKick: FunctionDef<[userId: number, reason: string], AdminResult | undefined>;
	AdminBan: FunctionDef<[userId: number, reason: string], AdminResult | undefined>;
	AdminUnban: FunctionDef<[userId: number], AdminResult | undefined>;
	AdminAnnounce: FunctionDef<[message: string], AdminResult | undefined>;
}

export const CLIENT_EVENTS: { readonly [K in keyof ClientEvents]: true } = {
	ArenaUpdate: true,
	RollResult: true,
	ShardDrop: true,
	DataUpdate: true,
	StateUpdate: true,
	PetNotice: true,
	PetVisualsUpdate: true,
	Announce: true,
	LeaderboardsUpdate: true,
};
export const SERVER_EVENTS: { readonly [K in keyof ServerEvents]: true } = {
	Roll: true,
	Strike: true,
	RetryWave: true,
	LevelPet: true,
	UseSkill: true,
	FusePets: true,
	UsePotion: true,
	UnlockPerk: true,
	CompleteTutorial: true,
	Rebirth: true,
	BuyUpgrade: true,
	UnlockUpgradeCategory: true,
	SetAuto: true,
	SetAutoRebirth: true,
	SetSoundSettings: true,
	SetKeepRarity: true,
	SetHidePets: true,
	SetGraphicsMode: true,
	SetPetEquipped: true,
	SetPetLocked: true,
	SetPetStackLocked: true,
	DeletePets: true,
	DeleteUnequippedPets: true,
	EquipBestPets: true,
	UnequipAllPets: true,
};
export const FUNCTIONS: { readonly [K in keyof Functions]: true } = {
	RequestDataSnapshot: true,
	GetLeaderboards: true,
	GetPlayerData: true,
	RequestArenas: true,
	RequestPetVisuals: true,
	GetPetExist: true,
	RedeemCode: true,
	ClaimDaily: true,
	ClaimQuest: true,
	SearchAdminPlayers: true,
	AdminSetStat: true,
	AdminResetData: true,
	AdminGrantGamePass: true,
	AdminKick: true,
	AdminBan: true,
	AdminUnban: true,
	AdminAnnounce: true,
};

function validId(value: unknown): value is string {
	return typeIs(value, "string") && value.size() > 0 && value.size() <= 80;
}

type Validator<A extends unknown[]> = (args: unknown[]) => args is A;

export const SERVER_EVENT_VALIDATORS: { readonly [K in keyof ServerEvents]: Validator<ServerEvents[K]> } = {
	Roll: (a): a is [] => a.size() === 0,
	Strike: (a): a is [] => a.size() === 0,
	RetryWave: (a): a is [] => a.size() === 0,
	LevelPet: (a): a is [string, 1 | 5] => a.size() === 2 && validId(a[0]) && (a[1] === 1 || a[1] === 5),
	UseSkill: (a): a is [string] => a.size() === 1 && validId(a[0]),
	FusePets: (a): a is [string] => a.size() === 1 && validId(a[0]),
	UsePotion: (a): a is [Potion] => a.size() === 1 && POTIONS.some(kind => a[0] === kind),
	UnlockPerk: (a): a is [string] => a.size() === 1 && typeIs(a[0], "string") && TOKEN_PERKS.some(perk => perk.Id === a[0]),
	CompleteTutorial: (a): a is [] => a.size() === 0,
	BuyUpgrade: (a): a is [string] => a.size() === 1 && typeIs(a[0], "string") && (a[0] as string).size() > 0 && (a[0] as string).size() <= 100,
	UnlockUpgradeCategory: (a): a is [string] => a.size() === 1 && typeIs(a[0], "string") && isUpgradeCategoryId(a[0] as string),
	SetAuto: (a): a is [boolean] => a.size() === 1 && typeIs(a[0], "boolean"),
	SetAutoRebirth: (a): a is [boolean] => a.size() === 1 && typeIs(a[0], "boolean"),
	SetSoundSettings: (a): a is [boolean, number, number] =>
		a.size() === 3 && typeIs(a[0], "boolean") &&
		typeIs(a[1], "number") && a[1] >= 0 && a[1] <= 1 &&
		typeIs(a[2], "number") && a[2] >= 0 && a[2] <= 1,
	SetKeepRarity: (a): a is [KeepRarity] =>
		a.size() === 1 && typeIs(a[0], "string") &&
		(a[0] === "All" || PET_RARITY_ORDER.includes(a[0] as (typeof PET_RARITY_ORDER)[number])),
	SetHidePets: (a): a is [HidePets] => a.size() === 1 && (a[0] === "Off" || a[0] === "Others" || a[0] === "All"),
	SetGraphicsMode: (a): a is [GraphicsMode] => a.size() === 1 && isGraphicsMode(a[0]),
	Rebirth: (a): a is [number] => a.size() === 1 && typeIs(a[0], "number") && a[0] === 1,
	SetPetEquipped: (a): a is [string, boolean] => a.size() === 2 && typeIs(a[0], "string") && a[0].size() <= 64 && typeIs(a[1], "boolean"),
	SetPetLocked: (a): a is [string, boolean] => a.size() === 2 && typeIs(a[0], "string") && a[0].size() <= 64 && typeIs(a[1], "boolean"),
	SetPetStackLocked: (a): a is [string, boolean] => a.size() === 2 && typeIs(a[0], "string") && a[0].size() <= 128 && typeIs(a[1], "boolean"),
	DeletePets: (a): a is [string[]] => {
		if (a.size() !== 1 || !typeIs(a[0], "table")) return false;
		const ids = a[0] as unknown[];
		if (ids.size() === 0 || ids.size() > 200) return false;
		for (const id of ids) if (!typeIs(id, "string") || (id as string).size() > 64) return false;
		return true;
	},
	DeleteUnequippedPets: (a): a is [] => a.size() === 0,
	EquipBestPets: (a): a is [] => a.size() === 0,
	UnequipAllPets: (a): a is [] => a.size() === 0,
};

export const FUNCTION_VALIDATORS: { readonly [K in keyof Functions]: Validator<Functions[K]["Args"]> } = {
	RequestDataSnapshot: (a): a is [] => a.size() === 0,
	GetLeaderboards: (a): a is [] => a.size() === 0,
	RequestArenas: (a): a is [] => a.size() === 0,
	RequestPetVisuals: (a): a is [] => a.size() === 0,
	GetPetExist: (a): a is [string, PetVariant, boolean] => a.size() === 3 && typeIs(a[0], "string") && (a[0] as string).size() <= 64 && (a[1] === "Normal" || a[1] === "Gold" || a[1] === "Rainbow") && typeIs(a[2], "boolean"),
	ClaimDaily: (a): a is [] => a.size() === 0,
	ClaimQuest: (a): a is [string] => a.size() === 1 && typeIs(a[0], "string") && (a[0] === "Rolls" || a[0] === "Kills" || a[0] === "Rebirths" || a[0] === "Levels" || a[0] === "Crits" || a[0] === "Gems" || a[0] === "Upgrades" || a[0] === "SpendGems"),
	SearchAdminPlayers: (a): a is [string] => a.size() === 1 && typeIs(a[0], "string") && (a[0] as string).size() <= 32,
	AdminSetStat: (a): a is [number, AdminStat, number] => a.size() === 3 && typeIs(a[0], "number") && a[0] > 0 && math.floor(a[0]) === a[0] && (a[1] === "Shards" || a[1] === "Rebirths" || a[1] === "Gems") && typeIs(a[2], "number") && a[2] === a[2] && a[2] >= 0 && a[2] < math.huge && math.floor(a[2]) === a[2],
	AdminResetData: (a): a is [number] => a.size() === 1 && typeIs(a[0], "number") && a[0] > 0 && math.floor(a[0]) === a[0],
	AdminGrantGamePass: (a): a is [number, AdminGamePass] => a.size() === 2 && typeIs(a[0], "number") && a[0] > 0 && math.floor(a[0]) === a[0] && isGamePassId(a[1] as string),
	AdminKick: (a): a is [number, string] => a.size() === 2 && typeIs(a[0], "number") && a[0] > 0 && math.floor(a[0]) === a[0] && typeIs(a[1], "string") && (a[1] as string).size() <= 160,
	AdminBan: (a): a is [number, string] => a.size() === 2 && typeIs(a[0], "number") && a[0] > 0 && math.floor(a[0]) === a[0] && typeIs(a[1], "string") && (a[1] as string).size() <= 160,
	AdminUnban: (a): a is [number] => a.size() === 1 && typeIs(a[0], "number") && a[0] > 0 && math.floor(a[0]) === a[0],
	AdminAnnounce: (a): a is [string] => a.size() === 1 && typeIs(a[0], "string") && (a[0] as string).size() >= 1 && (a[0] as string).size() <= 180,
	RedeemCode: (a): a is [string] => a.size() === 1 && typeIs(a[0], "string") && a[0].size() <= 40,
	GetPlayerData: (a): a is [number] => a.size() === 1 && typeIs(a[0], "number") && a[0] > 0 && a[0] < 2 ** 53 && math.floor(a[0]) === a[0],
};

export const DEFAULT_RATE_LIMIT: RateLimit = { PerSecond: 20, Burst: 40 };
export const RATE_LIMITS: { readonly [K in keyof ServerEvents | keyof Functions]?: RateLimit } = {
	Roll: { PerSecond: 4, Burst: 3 },
	Strike: { PerSecond: 2, Burst: 2 },
	RetryWave: { PerSecond: 1, Burst: 2 },
	LevelPet: { PerSecond: 5, Burst: 8 },
	UseSkill: { PerSecond: 6, Burst: 8 },
	FusePets: { PerSecond: 2, Burst: 3 },
	UsePotion: { PerSecond: 1, Burst: 3 },
	UnlockPerk: { PerSecond: 1, Burst: 2 },
	CompleteTutorial: { PerSecond: 1, Burst: 2 },
	Rebirth: { PerSecond: 8, Burst: 20 },
	BuyUpgrade: { PerSecond: 8, Burst: 20 },
	UnlockUpgradeCategory: { PerSecond: 4, Burst: 8 },
	SetAuto: { PerSecond: 4, Burst: 10 },
	SetAutoRebirth: { PerSecond: 4, Burst: 10 },
	SetSoundSettings: { PerSecond: 5, Burst: 10 },
	SetKeepRarity: { PerSecond: 4, Burst: 8 },
	SetHidePets: { PerSecond: 4, Burst: 8 },
	SetGraphicsMode: { PerSecond: 4, Burst: 8 },
	RedeemCode: { PerSecond: 1, Burst: 3 },
	ClaimDaily: { PerSecond: 1, Burst: 2 },
	ClaimQuest: { PerSecond: 2, Burst: 4 },
	SearchAdminPlayers: { PerSecond: 4, Burst: 10 },
	AdminSetStat: { PerSecond: 2, Burst: 5 },
	AdminResetData: { PerSecond: 1, Burst: 2 },
	AdminGrantGamePass: { PerSecond: 1, Burst: 2 },
	AdminKick: { PerSecond: 1, Burst: 2 },
	AdminBan: { PerSecond: 1, Burst: 2 },
	AdminUnban: { PerSecond: 1, Burst: 2 },
	AdminAnnounce: { PerSecond: 1, Burst: 2 },
	RequestDataSnapshot: { PerSecond: 1, Burst: 5 },
	GetPlayerData: { PerSecond: 1, Burst: 4 },
	RequestArenas: { PerSecond: 1, Burst: 3 },
	RequestPetVisuals: { PerSecond: 1, Burst: 3 },
	GetPetExist: { PerSecond: 8, Burst: 16 },
	SetPetEquipped: { PerSecond: 5, Burst: 10 },
	SetPetLocked: { PerSecond: 5, Burst: 10 },
	SetPetStackLocked: { PerSecond: 5, Burst: 10 },
	DeletePets: { PerSecond: 2, Burst: 4 },
	DeleteUnequippedPets: { PerSecond: 1, Burst: 2 },
	EquipBestPets: { PerSecond: 1, Burst: 2 },
	UnequipAllPets: { PerSecond: 1, Burst: 2 },
};
