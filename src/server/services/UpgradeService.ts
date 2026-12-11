import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { getUpgrade } from "shared/config/Upgrades";
import {
 canAccessUpgradeNode,
 getUpgradeNodeByName,
 categoryUpgradeKey,
 getUpgradeCategory,
 getUpgradeNode,
 isCategoryPurchased,
 isUpgradeCategoryId,
 isUpgradeNodePurchased,
 upgradeTierCost,
 UpgradeCategoryId,
} from "shared/config/UpgradeTree";
import { PlayerDataService } from "server/services/PlayerDataService";
import { ownsPass } from "shared/config/Monetization";
import { getFeatureUnlock, isFeatureUnlocked } from "shared/config/Progression";

/** Gem purchases, category unlocks and auto-clicker settings. All checks are server-side. */
export const UpgradeService: ServiceModule & {
 buy(player: Player, upgradeName: string): boolean;
 unlockCategory(player: Player, id: UpgradeCategoryId): boolean;
 setAuto(player: Player, which: "Free" | "Fast", enabled: boolean): boolean;
} = {
 Id: "UpgradeService",
 DependsOn: ["PlayerDataService"],

 Init() {
  Network.onServer("BuyUpgrade", (player, upgradeName) => {
   if (!typeIs(upgradeName, "string")) return;
   this.buy(player, upgradeName);
  });
  Network.onServer("UnlockUpgradeCategory", (player, id) => {
   if (!typeIs(id, "string") || !isUpgradeCategoryId(id)) return;
   this.unlockCategory(player, id);
  });
  Network.onServer("SetAuto", (player, which, enabled) => {
   if (which !== "Free" && which !== "Fast") return;
   this.setAuto(player, which, enabled);
  });
 },

 buy(player: Player, upgradeName: string): boolean {
  const node = getUpgradeNode(upgradeName) ?? getUpgradeNodeByName(upgradeName);
  const data = PlayerDataService.getData(player);
  if (!node || !data || !canAccessUpgradeNode(data, node.Id)) return false;
  if (node.Type === "Feature") {
   const feature = node.FeatureId ? getFeatureUnlock(node.FeatureId) : undefined;
   if (!feature || isFeatureUnlocked(data, feature.Id) || data.Gems < feature.Cost) return false;
   if (feature.Cost > 0 && !PlayerDataService.decrement(player, ["Gems"], feature.Cost)) return false;
   return PlayerDataService.set(player, ["Unlocks", feature.Id], true);
  }
  if (node.Type !== "Upgrade" || !node.UpgradeId || !node.Level) return false;
  const def = getUpgrade(node.UpgradeId);
  if (!def || !node.TargetLevel) return false;
  const cost = upgradeTierCost(def, node.Level, data.Upgrades[def.Id] ?? 0);
  if (data.Gems < cost) return false;
  if (cost > 0 && !PlayerDataService.decrement(player, ["Gems"], cost)) return false;
  return PlayerDataService.set(player, ["Upgrades", def.Id], node.TargetLevel);
 },

 unlockCategory(player: Player, id: UpgradeCategoryId): boolean {
  const def = getUpgradeCategory(id);
  const data = PlayerDataService.getData(player);
  const parent = def ? getUpgradeNode(def.Parent) : undefined;
  if (!def || !data || !parent || isCategoryPurchased(data, id)) return false;
  if (!isUpgradeNodePurchased(data, parent)) return false;
  if (data.Gems < def.BaseCost) return false;

  PlayerDataService.decrement(player, ["Gems"], def.BaseCost);
  PlayerDataService.set(player, ["Upgrades", categoryUpgradeKey(id)], 1);
  return true;
 },

 setAuto(player: Player, which: "Free" | "Fast", enabled: boolean) {
  const data = PlayerDataService.getData(player);
  if (!data || !isFeatureUnlocked(data, "Click")) return false;

  if (which === "Free") {
   if (enabled && (data.Upgrades.AutoClicker ?? 0) <= 0) return false;
  } else {
   if (enabled && !ownsPass(data, "AutoClicker")) return false;
  }

  if (data.AutoClick[which] === enabled) return true;
  PlayerDataService.set(player, ["AutoClick", which], enabled);
  return true;
 },
};
