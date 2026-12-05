import { Workspace } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerStateService } from "server/services/PlayerStateService";
import { AchievementService } from "server/services/AchievementService";
import { GlobalEvent } from "server/state/GlobalEvent";
import { clickAmount } from "shared/config/Economy";
import { advanceCombo,comboMultiplier,comboWindow,comboBonus,comboCap,critChance,critMultiplier,gemFindChance,gemFindAmount,autoPowerMultiplier } from "shared/config/ClickBonuses";
import { Path } from "shared/utils/Path";
import { getUpgradeLevel } from "shared/config/Upgrades";
import { equippedPetMultiplier } from "shared/config/Pets";
interface ComboState {Count:number;Last:number;}
const combos=new Map<Player,ComboState>();
export const ClicksService:ServiceModule&{performClicks(player:Player,count:number,manual?:boolean):number}={
 Id:"ClicksService",DependsOn:["PlayerDataService","AchievementService"],
 Init(){Network.onServer("Click",player=>this.performClicks(player,1,true));},
 PlayerRemoving(player){combos.delete(player);},
 performClicks(player,count,manual=false){
  const data=PlayerDataService.getData(player); if(!data||count<=0)return 0;
  let perClick=clickAmount(data.Rebirths,getUpgradeLevel(data,"ClickPower"))*GlobalEvent.getMultiplier()*equippedPetMultiplier(data.Pets??[]);
  let crit=false; let gemFind=0;
  if(manual){
   const now=Workspace.GetServerTimeNow(); const state=combos.get(player)??{Count:0,Last:0};
   const window=comboWindow(getUpgradeLevel(data,"ComboKeeper")); const [newCount,newLast]=advanceCombo(state.Count,state.Last,now,window);
   const changed=newCount!==state.Count||newLast!==state.Last; state.Count=newCount;state.Last=newLast;combos.set(player,state);
   if(changed){PlayerStateService.set(player,["ComboCount"],newCount);PlayerStateService.set(player,["ComboExpiresAt"],newLast+window);}
   perClick*=comboMultiplier(state.Count,comboBonus(getUpgradeLevel(data,"ComboPower")),comboCap(getUpgradeLevel(data,"ComboSpeed")));
   if(math.random()<critChance(getUpgradeLevel(data,"CritChance"))){perClick*=critMultiplier(getUpgradeLevel(data,"CritPower"));crit=true;}
   if(math.random()<gemFindChance(getUpgradeLevel(data,"GemFinder")))gemFind=gemFindAmount(data.Rebirths);
  }else perClick*=autoPowerMultiplier(getUpgradeLevel(data,"AutoPower"));
  const total=perClick*count; const gained=total>0; const changes:Array<[Path,number]>=[[["ClickCount"],count]];
  if(gained)changes.push([["Clicks"],total]);if(gained&&crit)changes.push([["CritCount"],1]);if(gained&&gemFind>0)changes.push([["Gems"],gemFind]);
  PlayerDataService.incrementMany(player,changes);
  if(gained&&crit)Network.fireClient("CritClick",player,total);
  AchievementService.check(player);return total;
 },
};
