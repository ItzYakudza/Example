import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { getUpgrade } from "shared/config/Upgrades";
import { canAccessUpgradeNode, getUpgradeNodeByName, getUpgradeNode, upgradeTierCost } from "shared/config/UpgradeTree";
import { PlayerDataService } from "server/services/PlayerDataService";
import { ownsPass } from "shared/config/Monetization";

/** Upgrade purchases and auto-clicker settings. All checks are server-side. */
export const UpgradeService: ServiceModule & {
 buy(player: Player, upgradeName: string): boolean;
 setAuto(player: Player, which: "Free" | "Fast", enabled: boolean): boolean;
} = {
 Id: "UpgradeService",
 DependsOn: ["PlayerDataService"],

 Init() {
  Network.onServer("BuyUpgrade", (player, upgradeName) => {
   if (!typeIs(upgradeName, "string")) return;
   this.buy(player, upgradeName);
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
  if (node.Type !== "Upgrade" || !node.UpgradeId || !node.Level) return false;
  const def = getUpgrade(node.UpgradeId);
  if (!def || !node.TargetLevel) return false;
  const cost = upgradeTierCost(def, node.Level, data.Upgrades[def.Id] ?? 0);
  if (data.Gems < cost) return false;
  if (cost > 0 && !PlayerDataService.decrement(player, ["Gems"], cost)) return false;
  return PlayerDataService.set(player, ["Upgrades", def.Id], node.TargetLevel);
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
