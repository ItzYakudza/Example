// shared/data/PlayerData.ts
import type { PetVariant } from "shared/config/Pets";
import { DEFAULT_PLAYER_SETTINGS } from "shared/config/Settings";
import type { PlayerSettings } from "shared/config/Settings";
import { DEFAULT_PLAYER_TOTALS } from "shared/config/PlayerTotals";
import type { UpgradeId } from "shared/config/Upgrades";
import type { UpgradeCategoryId } from "shared/config/UpgradeTree";

/** Schema version. Bump and add a migration whenever persisted data changes. */
export const DATA_VERSION = 24;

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
	Tiers: { Clicks: number; Eggs: number; Rebirths: number; Spins: number; Crits: number; Gems: number; Upgrades: number; SpendGems: number };
	Clicks: number;
	Eggs: number;
	Rebirths: number;
	Spins: number;
	Crits: number;
	Gems: number;
	Upgrades: number;
	SpendGems: number;
	Claimed: { Clicks: boolean; Eggs: boolean; Rebirths: boolean; Spins: boolean; Crits: boolean; Gems: boolean; Upgrades: boolean; SpendGems: boolean };
}

export interface PlayerData {
	Version: number;
	Playtime: number;
	OpenedEggs: number;
	Totals: Record<string, number>;
	Clicks: number;
	Gems: number;
	Rebirths: number;
	FirstJoin: number;
	ClickCount: number;
	AutoClick: boolean;
	AutoRebirth: { Enabled: boolean; RebirthCount: number };
	GamePasses: Record<string, PassRecord>;
	Receipts: Record<string, boolean>;
	Upgrades: UpgradeProgress;
	TutorialCompleted: boolean;
	RedeemedCodes: Record<string, boolean>;
	NextFreeSpin: number;
	CritCount: number;
	SpinCount: number;
	DailyStreak: number;
	LastDaily: number;
	Quests: QuestProgress;
	Pets: PetStack[];
	Settings: PlayerSettings;
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
	Version: DATA_VERSION,
	Playtime: 0,
	OpenedEggs: 0,
	Totals: { ...DEFAULT_PLAYER_TOTALS },
	Clicks: 0,
	Gems: 0,
	Rebirths: 0,
	FirstJoin: 0,
	ClickCount: 0,
	AutoClick: false,
	AutoRebirth: { Enabled: false, RebirthCount: 0 },
	GamePasses: {},
	Receipts: {},
	Upgrades: {},
	TutorialCompleted: false,
	RedeemedCodes: {},
	NextFreeSpin: 0,
	CritCount: 0,
	SpinCount: 0,
	DailyStreak: 0,
	LastDaily: 0,
	Quests: { Day: 0, Tiers: { Clicks: 0, Eggs: 0, Rebirths: 0, Spins: 0, Crits: 0, Gems: 0, Upgrades: 0, SpendGems: 0 }, Clicks: 0, Eggs: 0, Rebirths: 0, Spins: 0, Crits: 0, Gems: 0, Upgrades: 0, SpendGems: 0, Claimed: { Clicks: false, Eggs: false, Rebirths: false, Spins: false, Crits: false, Gems: false, Upgrades: false, SpendGems: false } },
	Pets: [],
	Settings: { ...DEFAULT_PLAYER_SETTINGS },
};
