// shared/data/PlayerData.ts
import type { PetVariant } from "shared/config/Pets";
import { DEFAULT_PLAYER_SETTINGS } from "shared/config/Settings";
import type { PlayerSettings } from "shared/config/Settings";
import { DEFAULT_PLAYER_TOTALS } from "shared/config/PlayerTotals";
import type { UpgradeId } from "shared/config/Upgrades";
import type { UpgradeCategoryId } from "shared/config/UpgradeTree";

/** Schema version. Bump and add a migration whenever persisted data changes. */
export const DATA_VERSION = 1;

export type { PlayerSettings, KeepRarity, HidePets, GraphicsMode } from "shared/config/Settings";
export type { PetVariant } from "shared/config/Pets";

export interface PassRecord {
	Owned: boolean;
	Awarded?: boolean;
	GiftedBy: number;
	AcquiredAt: number;
}

/** One unique pet. Instances remain individually addressable for equip order and visuals. */
export interface PetInstance {
	Id: string;
	AcquiredAt: number;
	Equipped: boolean;
	EquippedAt?: number;
	Level?: number;
}

/** Canonical persisted inventory unit. Count is always Instances.size(). */
export interface PetStack {
	Id: string;
	PetId: string;
	Variant: PetVariant;
	Shiny: boolean;
	Locked: boolean;
	Instances: PetInstance[];
}

export type UpgradeStorageKey = UpgradeId | `Category_${UpgradeCategoryId}`;
export type UpgradeProgress = Partial<Record<UpgradeStorageKey, number>>;

export interface QuestProgress {
	Day: number;
	Tiers: { Rolls: number; Kills: number; Rebirths: number; Levels: number; Crits: number; Gems: number; Upgrades: number; SpendGems: number };
	Rolls: number;
	Kills: number;
	Rebirths: number;
	Levels: number;
	Crits: number;
	Gems: number;
	Upgrades: number;
	SpendGems: number;
	Claimed: { Rolls: boolean; Kills: boolean; Rebirths: boolean; Levels: boolean; Crits: boolean; Gems: boolean; Upgrades: boolean; SpendGems: boolean };
}

export type Potion = "Luck" | "Damage" | "Shards";
export type PotionCounts = Record<Potion, number>;

export interface PlayerData {
	Shards: number;
	Tokens: number;
	Kills: number;
	Levels: number;
	Rolls: number;
	MaxWave: number;
	/** Best completed wave since the last rebirth, including failed attempts. */
	RunBest: number;
	Collection: Record<string, boolean>;
	Potions: PotionCounts;
	BoostUntil: PotionCounts;
	PlaytimeRewards: { Day: number; Seconds: number; Claimed: number };
	Version: number;
	Playtime: number;
	Totals: Record<string, number>;
	Gems: number;
	Rebirths: number;
	FirstJoin: number;
	AutoRoll: boolean;
	AutoRebirth: boolean;
	GamePasses: Record<string, PassRecord>;
	Upgrades: UpgradeProgress;
	TutorialCompleted: boolean;
	RedeemedCodes: Record<string, boolean>;
	CritCount: number;
	DailyStreak: number;
	LastDaily: number;
	Quests: QuestProgress;
	Pets: PetStack[];
	Settings: PlayerSettings;
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
	Version: DATA_VERSION,
	Shards: 0,
	Tokens: 0,
	Kills: 0,
	Levels: 0,
	Rolls: 0,
	MaxWave: 0,
	RunBest: 0,
	Collection: {},
	Potions: { Luck: 0, Damage: 0, Shards: 0 },
	BoostUntil: { Luck: 0, Damage: 0, Shards: 0 },
	PlaytimeRewards: { Day: 0, Seconds: 0, Claimed: 0 },
	Playtime: 0,
	Totals: { ...DEFAULT_PLAYER_TOTALS },
	Gems: 0,
	Rebirths: 0,
	FirstJoin: 0,
	AutoRoll: false,
	AutoRebirth: false,
	GamePasses: {},
	Upgrades: {},
	TutorialCompleted: false,
	RedeemedCodes: {},
	CritCount: 0,
	DailyStreak: 0,
	LastDaily: 0,
	Quests: { Day: 0, Tiers: { Rolls: 0, Kills: 0, Rebirths: 0, Levels: 0, Crits: 0, Gems: 0, Upgrades: 0, SpendGems: 0 }, Rolls: 0, Kills: 0, Rebirths: 0, Levels: 0, Crits: 0, Gems: 0, Upgrades: 0, SpendGems: 0, Claimed: { Rolls: false, Kills: false, Rebirths: false, Levels: false, Crits: false, Gems: false, Upgrades: false, SpendGems: false } },
	Pets: [],
	Settings: { ...DEFAULT_PLAYER_SETTINGS },
};
