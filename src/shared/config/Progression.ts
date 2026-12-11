import { FeatureId, PlayerData } from "shared/data/PlayerData";
export interface FeatureUnlockDef { Id: FeatureId; Name: string; Description: string; Cost: number; Parent?: FeatureId; }
/** All gameplay access is configured here; each entry becomes a node in the upgrade tree. */
export const FEATURE_UNLOCKS: readonly FeatureUnlockDef[] = [
 { Id: "Click", Name: "Click Button", Description: "Unlock manual clicking and the main gameplay HUD.", Cost: 0 },
 { Id: "Rebirth", Name: "Rebirths", Description: "Unlock the rebirth system and its upgrades.", Cost: 0, Parent: "Click" },
 { Id: "Pets", Name: "Pets", Description: "Unlock eggs, hatching and pet inventory.", Cost: 7, Parent: "Rebirth" },
 { Id: "Spin", Name: "Lucky Spin", Description: "Unlock the lucky spin.", Cost: 14, Parent: "Pets" },
 { Id: "Daily", Name: "Daily Rewards", Description: "Unlock daily login rewards.", Cost: 7, Parent: "Spin" },
 { Id: "Codes", Name: "Redeem Codes", Description: "Unlock the code redemption panel.", Cost: 0, Parent: "Daily" },
 { Id: "Stats", Name: "Statistics", Description: "Unlock your player statistics.", Cost: 0, Parent: "Codes" },
 { Id: "Shop", Name: "Shop", Description: "Unlock game passes and gem offers.", Cost: 14, Parent: "Stats" },
];
export function getFeatureUnlock(id: string): FeatureUnlockDef | undefined { for (const def of FEATURE_UNLOCKS) if (def.Id === id) return def; return undefined; }
export function isFeatureUnlocked(data: Pick<PlayerData, "Unlocks"> | undefined, id: FeatureId): boolean { return data?.Unlocks?.[id] === true; }
