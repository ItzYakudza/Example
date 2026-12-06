import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { getUpgrade, upgradeCost } from "shared/config/Upgrades";
import {
 canAccessUpgradeNode,
 categoryUpgradeKey,
 getUpgradeCategory,
 getUpgradeNode,
 isCategoryPurchased,
 isUpgradeCategoryId,
 isUpgradeNodePurchased,
 UpgradeCategoryId,
} from "shared/config/UpgradeTree";
import { PlayerDataService } from "server/services/PlayerDataService";
import { ownsPass } from "shared/config/Monetization";

/** Gem purchases, category unlocks and auto-clicker settings. All checks are server-side. */
export const UpgradeService: ServiceModule & {
 buy(player: Player, nodeId: string): boolean;
 unlockCategory(player: Player, id: UpgradeCategoryId): boolean;
 setAuto(player: Player, which: "Free" | "Fast", enabled: boolean): boolean;
} = {
 Id: "UpgradeService",
 DependsOn: ["PlayerDataService"],

 Init() {
  Network.onServer("BuyUpgrade", (player, nodeId) => {
   if (!typeIs(nodeId, "string")) return;
   this.buy(player, nodeId);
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

 buy(player: Player, nodeId: string): boolean {
  const node = getUpgradeNode(nodeId);
  const def = node?.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
  const data = PlayerDataService.getData(player);
  if (!node || node.Type !== "Upgrade" || !def || !node.Level || !data) return false;
  if (!canAccessUpgradeNode(data, nodeId)) return false;
  if (data.Rebirths < def.RequiredRebirths) return false;

  const level = node.Level - 1;
  const cost = upgradeCost(def, level);
  if (data.Gems < cost) return false;

  PlayerDataService.decrement(player, ["Gems"], cost);
  PlayerDataService.set(player, ["Upgrades", def.Id], node.Level);
  return true;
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
  if (!data) return false;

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
