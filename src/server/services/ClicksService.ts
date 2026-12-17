import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { clickMultiplier } from "shared/config/Economy";
import { critChance, critMultiplier, gemFindChance, gemFindAmount } from "shared/config/ClickBonuses";
import { Path } from "shared/utils/Path";
import { getUpgradeLevel } from "shared/config/Upgrades";
import { flattenPetStacks } from "shared/data/PetStacks";
import { ownsPass, VIP_GEM_MULTIPLIER } from "shared/config/Monetization";

export const ClicksService: ServiceModule & { performClicks(player: Player, count: number, manual?: boolean): number } = {
 Id: "ClicksService",
 DependsOn: ["PlayerDataService"],
 Init() { Network.onServer("Click", player => this.performClicks(player, 1, true)); },
 performClicks(player, count, manual = false) {
  const data = PlayerDataService.getData(player);
  if (!data || count <= 0) return 0;

  const basePerClick = clickMultiplier(data.Rebirths, getUpgradeLevel(data, "ClickPower"), flattenPetStacks(data.Pets), ownsPass(data, "VIP"));
  const chance = critChance(getUpgradeLevel(data, "CritChance"));
  const critPower = critMultiplier(getUpgradeLevel(data, "CritPower"));
  let critCount = 0;
  for (let i = 0; i < count; i++) if (math.random() < chance) critCount++;
  const critAverageMultiplier = 1 + (critCount / count) * (critPower - 1);
  const perClick = basePerClick * critAverageMultiplier;
  const crit = critCount > 0;
  const gemFind = manual && math.random() < gemFindChance(getUpgradeLevel(data, "GemFinder"))
   ? math.max(1, math.floor(gemFindAmount(data.Rebirths) * (ownsPass(data, "VIP") ? VIP_GEM_MULTIPLIER : 1)))
   : 0;

  const total = perClick * count;
  const gained = total > 0;
  const changes: Array<[Path, number]> = [[[ "ClickCount" ], count]];
  if (gained) changes.push([[ "Clicks" ], total]);
  if (gained && crit) changes.push([[ "CritCount" ], critCount]);
  if (gained && gemFind > 0) changes.push([[ "Gems" ], gemFind]);
  PlayerDataService.incrementMany(player, changes);
  if (gained) Network.fireClient("ClickPopup", player, total, !manual, crit);
  if (gained && crit) Network.fireClient("CritClick", player, total);
  return total;
 },
};
