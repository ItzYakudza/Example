import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { getUpgrade, getUpgradeLevel, upgradeCost } from "shared/config/Upgrades";
import {
 canAccessUpgrade,
 categoryUpgradeKey,
 getUpgradeCategory,
 isCategoryPurchased,
 UpgradeCategoryId,
} from "shared/config/UpgradeTree";
import { PlayerDataService } from "server/services/PlayerDataService";
import { ownsPass } from "shared/config/Monetization";

/** Gem purchases, category unlocks and auto-clicker settings. All checks are server-side. */
export const UpgradeService: ServiceModule & {
 buy(player: Player, id: string): boolean;
 unlockCategory(player: Player, id: string): boolean;
 setAuto(player: Player, which: "Free" | "Fast", enabled: boolean): boolean;
} = {
 Id: "UpgradeService",
 DependsOn: ["PlayerDataService"],

 Init() {
  Network.onServer("BuyUpgrade", (player, id) => {
   this.buy(player, id);
  });
  Network.onServer("UnlockUpgradeCategory", (player, id) => {
   if (!typeIs(id, "string")) return;
   this.unlockCategory(player, id as UpgradeCategoryId);
  });
  Network.onServer("SetAuto", (player, which, enabled) => {
   if (which !== "Free" && which !== "Fast") return;
   this.setAuto(player, which, enabled);
  });
 },

 buy(player: Player, id: string): boolean {
  const def = getUpgrade(id);
  const data = PlayerDataService.getData(player);
  if (!def || !data || !canAccessUpgrade(data, id)) return false;
  if (data.Rebirths < def.RequiredRebirths) return false;

  const level = getUpgradeLevel(data, def.Id);
  if (level >= def.MaxLevel) return false;

  const cost = upgradeCost(def, level);
  if (data.Gems < cost) return false;

  PlayerDataService.decrement(player, ["Gems"], cost);
  PlayerDataService.set(player, ["Upgrades", def.Id], level + 1);
  return true;
 },

 unlockCategory(player: Player, id: UpgradeCategoryId): boolean {
  const def = getUpgradeCategory(id);
  const data = PlayerDataService.getData(player);
  if (!def || !data || isCategoryPurchased(data, id)) return false;
  if (getUpgradeLevel(data, def.Parent) < 1) return false;
  if (data.Gems < def.BaseCost) return false;

  PlayerDataService.decrement(player, ["Gems"], def.BaseCost);
  PlayerDataService.set(player, ["Upgrades", categoryUpgradeKey(id)], 1);
  return true;
 },

 setAuto(player: Player, which: "Free" | "Fast", enabled: boolean) {
  const data = PlayerDataService.getData(player);
  if (!data) return false;

  if (which === "Free") {
   if (enabled && getUpgradeLevel(data, "AutoClicker") <= 0) return false;
  } else {
   if (enabled && !ownsPass(data, "AutoClicker")) return false;
  }

  if (data.AutoClick[which] === enabled) return true;
  PlayerDataService.set(player, ["AutoClick", which], enabled);
  return true;
 },
};
