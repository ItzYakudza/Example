// shared/data/PlayerData.ts
import type { PetRarity } from "shared/config/PetCatalog";

/** Schema version. Bump and add a migration whenever persisted data changes. */
export const DATA_VERSION = 18;

export interface PassRecord {
	Owned: boolean;
	Awarded?: boolean;
	GiftedBy: number;
	AcquiredAt: number;
}

export type PetVariant = "Normal" | "Gold" | "Rainbow";
export type KeepRarity = "All" | PetRarity;
export type GraphicsMode = "Low" | "Balanced" | "High";

export interface PlayerSettings {
	SoundsEnabled: boolean;
	SfxVolume: number;
	MusicVolume: number;
	KeepRarity: KeepRarity;
	GraphicsMode: GraphicsMode;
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

/** Flattened client/visual representation; never persisted in PlayerData.Pets. */
export interface PetRecord {
	Id: string;
	PetId: string;
	AcquiredAt: number;
	Equipped: boolean;
	EquippedAt?: number;
	Variant: PetVariant;
	Shiny: boolean;
	Locked: boolean;
}

export type UpgradeStorageKey =
	| "ClickPower" | "AutoClicker" | "GemBoost" | "RebirthSlots" | "CritChance" | "CritPower"
	| "GemFinder" | "EggOpenAmount" | "EquipPets" | "PetStorage"
	| "Category_Precision" | "Category_Fortune" | "Category_Pets";
export type UpgradeProgress = Partial<Record<UpgradeStorageKey, number>>;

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
	Pets: PetStack[];
	Settings: PlayerSettings;
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
<<<<<<< HEAD
	Version: DATA_VERSION,
	Playtime: 0,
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
	Pets: [],
	Settings: { SoundsEnabled: true, SfxVolume: 0.8, MusicVolume: 0.2, KeepRarity: "All", GraphicsMode: "High" },
=======
	Version: DATA_VERSION, Playtime: 0, OpenedEggs: 0, Totals: { Clicks: 0, Gems: 0 }, Clicks: 0, Gems: 0, Rebirths: 0, FirstJoin: 0, ClickCount: 0,
	AutoClick: false, AutoRebirth: { Enabled: false, RebirthCount: 0 }, GamePasses: {}, Receipts: {},
	Upgrades: {}, TutorialCompleted: false, RedeemedCodes: {}, NextFreeSpin: 0, CritCount: 0,
	SpinCount: 0, DailyStreak: 0, LastDaily: 0, Pets: [],
	Settings: { SoundsEnabled: true, SfxVolume: 0.8, MusicVolume: 0.2, KeepRarity: "All", GraphicsMode: "Balanced" },
>>>>>>> 6f8297f2b52adfdb142813d71654acc792ab0d93
};
