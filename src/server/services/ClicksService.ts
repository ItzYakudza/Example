import { Workspace } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerStateService } from "server/services/PlayerStateService";
import { clickMultiplier } from "shared/config/Economy";
import { comboMultiplier, comboWindow, comboBonus, comboCap, critChance, critMultiplier, gemFindChance, gemFindAmount, COMBO_MIN_GAP } from "shared/config/ClickBonuses";
import { Path } from "shared/utils/Path";
import { isFeatureUnlocked } from "shared/config/Progression";
import { getUpgradeLevel } from "shared/config/Upgrades";

interface ComboState {
 Count: number;
 LastClick: number;
 LastAdvance: number;
}
const combos = new Map<Player, ComboState>();

export const ClicksService: ServiceModule & { performClicks(player: Player, count: number, manual?: boolean): number } = {
 Id: "ClicksService",
 DependsOn: ["PlayerDataService"],
 Init() { Network.onServer("Click", player => this.performClicks(player, 1, true)); },
 PlayerRemoving(player) { combos.delete(player); },
 performClicks(player, count, manual = false) {
  const data = PlayerDataService.getData(player);
  if (!data || !isFeatureUnlocked(data, "Click") || count <= 0) return 0;

  const now = Workspace.GetServerTimeNow();
  const state = combos.get(player) ?? { Count: 0, LastClick: 0, LastAdvance: 0 };
  const window = comboWindow(getUpgradeLevel(data, "ComboKeeper"));
  const comboWasReset = state.Count <= 0 || now - state.LastClick > window;

  // Таймер сбрасывается от каждого клика, а рост комбо ограничен отдельным интервалом.
  const comboAdvances = comboWasReset
   ? 1
   : math.min(count, math.floor((now - state.LastAdvance) / COMBO_MIN_GAP));
  const startingCombo = comboWasReset ? 0 : state.Count;
  let comboBonusMultiplier: number;

  if (comboAdvances > 0) {
   const powerBonus = comboBonus(getUpgradeLevel(data, "ComboPower"));
   const cap = comboCap(getUpgradeLevel(data, "ComboSpeed"));
   let multiplierTotal = 0;
   for (let i = 1; i <= count; i++) {
    multiplierTotal += comboMultiplier(startingCombo + math.min(i, comboAdvances), powerBonus, cap);
   }
   comboBonusMultiplier = multiplierTotal / count;
   state.Count = startingCombo + comboAdvances;
   state.LastAdvance = comboWasReset ? now : state.LastAdvance + comboAdvances * COMBO_MIN_GAP;
   PlayerStateService.set(player, ["ComboCount"], state.Count);
  } else {
   comboBonusMultiplier = comboMultiplier(state.Count, comboBonus(getUpgradeLevel(data, "ComboPower")), comboCap(getUpgradeLevel(data, "ComboSpeed")));
  }

  state.LastClick = now;
  combos.set(player, state);
  PlayerStateService.set(player, ["ComboExpiresAt"], now + window);

  const basePerClick = clickMultiplier(data.Rebirths, getUpgradeLevel(data, "ClickPower"), data.Pets ?? [], comboBonusMultiplier);
  const chance = critChance(getUpgradeLevel(data, "CritChance"));
  const critPower = critMultiplier(getUpgradeLevel(data, "CritPower"));
  let critCount = 0;
  for (let i = 0; i < count; i++) if (math.random() < chance) critCount++;
  const critAverageMultiplier = 1 + (critCount / count) * (critPower - 1);
  const perClick = basePerClick * critAverageMultiplier;
  const crit = critCount > 0;
  const gemFind = manual && math.random() < gemFindChance(getUpgradeLevel(data, "GemFinder")) ? gemFindAmount(data.Rebirths) : 0;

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
