// shared/data/PlayerData.ts

/** Версия схемы. Меняешь структуру данных: подними число и допиши миграцию в Migrations.ts. */
export const DATA_VERSION = 10;

export interface PassRecord {
 Owned: boolean;
 Awarded?: boolean;
 GiftedBy: number;
 AcquiredAt: number;
}

export type PetVariant = "Normal" | "Gold" | "Rainbow";
export type FeatureId = "Click" | "Rebirth" | "Pets" | "Spin" | "Daily" | "Codes" | "Stats" | "Shop";

export interface PetRecord {
 Id: string;
 PetId: string;
 AcquiredAt: number;
 Equipped: boolean;
 Variant: PetVariant;
 Shiny: boolean;
 Locked: boolean;
}

export type UpgradeStorageKey = "ClickPower" | "AutoClicker" | "GemBoost" | "RebirthSlots" | "CritChance" | "CritPower" | "ComboPower" | "ComboKeeper" | "ComboSpeed" | "GemFinder" | "Category_Precision" | "Category_Combo" | "Category_Fortune";
export type UpgradeProgress = Partial<Record<UpgradeStorageKey, number>>;

export interface PlayerData {
 Version: number;
 Playtime: number;
 Clicks: number;
 Gems: number;
 Rebirths: number;
 FirstJoin: number;
 ClickCount: number;
 AutoClick: { Free: boolean; Fast: boolean };
 AutoRebirth: { Enabled: boolean; RebirthCount: number };
 GamePasses: Record<string, PassRecord>;
 Receipts: Record<string, boolean>;
 Upgrades: UpgradeProgress;
 Unlocks: Partial<Record<FeatureId, boolean>>;
  RedeemedCodes: Record<string, boolean>;
 NextFreeSpin: number;
 CritCount: number;
 SpinCount: number;
 DailyStreak: number;
 LastDaily: number;
 Pets: PetRecord[];
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
 Version: DATA_VERSION,
 Playtime: 0,
 Clicks: 0,
 Gems: 0,
 Rebirths: 0,
 FirstJoin: 0,
 ClickCount: 0,
 AutoClick: { Free: false, Fast: false },
 AutoRebirth: { Enabled: false, RebirthCount: 0 },
 GamePasses: {},
 Receipts: {},
 Upgrades: {},
 Unlocks: {},
 RedeemedCodes: {},
 NextFreeSpin: 0,
 CritCount: 0,
 SpinCount: 0,
 DailyStreak: 0,
 LastDaily: 0,
 Pets: [],
};
