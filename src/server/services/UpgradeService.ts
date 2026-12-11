import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { getUpgrade } from "shared/config/Upgrades";
import { canAccessUpgradeNode, getUpgradeNodeByName, getUpgradeNode, upgradeTierCost } from "shared/config/UpgradeTree";
import { PlayerDataService } from "server/services/PlayerDataService";

/** Upgrade purchases and the single AutoClick setting. All checks are server-side. */
export const UpgradeService: ServiceModule & {
 buy(player: Player, upgradeName: string): boolean;
 setAuto(player: Player, enabled: boolean): boolean;
} = {
 Id: "UpgradeService",
 DependsOn: ["PlayerDataService"],

 Init() {
  Network.onServer("BuyUpgrade", (player, upgradeName) => {
   if (!typeIs(upgradeName, "string")) return;
   this.buy(player, upgradeName);
  });
  Network.onServer("SetAuto", (player, enabled) => {
   this.setAuto(player, enabled);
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

 setAuto(player: Player, enabled: boolean): boolean {
  const data = PlayerDataService.getData(player);
  if (!data || (enabled && (data.Upgrades.AutoClicker ?? 0) <= 0)) return false;
  if (data.AutoClick === enabled) return true;
  return PlayerDataService.set(player, ["AutoClick"], enabled);
 },
};
