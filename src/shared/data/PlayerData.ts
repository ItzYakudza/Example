// shared/data/PlayerData.ts

/** Версия схемы. Меняешь структуру данных: подними число и допиши миграцию в Migrations.ts. */
export const DATA_VERSION = 5;

export interface PassRecord {
 Owned: boolean;
 GiftedBy: number;
 AcquiredAt: number;
}

export type PetVariant = "Normal" | "Gold" | "Rainbow";

export interface PetRecord {
 Id: string;
 PetId: string;
 AcquiredAt: number;
 Equipped: boolean;
 Variant: PetVariant;
 Shiny: boolean;
 Locked: boolean;
}

export interface PlayerData {
 Version: number;
 Playtime: number;
 Clicks: number;
 Gems: number;
 Rebirths: number;
 FirstJoin: number;
 ClickCount: number;
 Auto: { Free: boolean; Fast: boolean; Rebirth: boolean; RebirthDescending: boolean; RebirthCount: number };
 GamePasses: Record<string, PassRecord>;
 Receipts: Record<string, boolean>;
 Upgrades: Record<string, number>;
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
 Auto: { Free: false, Fast: false, Rebirth: false, RebirthDescending: false, RebirthCount: 1 },
 GamePasses: {},
 Receipts: {},
 Upgrades: {},
 RedeemedCodes: {},
 NextFreeSpin: 0,
 CritCount: 0,
 SpinCount: 0,
 DailyStreak: 0,
 LastDaily: 0,
 Pets: [],
};
