import { Workspace } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerStateService } from "server/services/PlayerStateService";
import { clickMultiplier } from "shared/config/Economy";
import { advanceCombo,comboMultiplier,comboWindow,comboBonus,comboCap,critChance,critMultiplier,gemFindChance,gemFindAmount,COMBO_MIN_GAP } from "shared/config/ClickBonuses";
import { Path } from "shared/utils/Path";
import { getUpgradeLevel } from "shared/config/Upgrades";
interface ComboState {Count:number;Last:number;}
const combos=new Map<Player,ComboState>();
export const ClicksService:ServiceModule&{performClicks(player:Player,count:number,manual?:boolean):number}={
 Id:"ClicksService",DependsOn:["PlayerDataService"],
 Init(){Network.onServer("Click",player=>this.performClicks(player,1,true));},
 PlayerRemoving(player){combos.delete(player);},
 performClicks(player,count,manual=false){
  const data=PlayerDataService.getData(player); if(!data||count<=0)return 0;
  let comboBonusMultiplier=1;
  let crit=false; let gemFind=0;
  if(manual){
   const now=Workspace.GetServerTimeNow(); const state=combos.get(player)??{Count:0,Last:0};
   const window=comboWindow(getUpgradeLevel(data,"ComboKeeper")); const [newCount,newLast]=advanceCombo(state.Count,state.Last,now,window);
   const changed=newCount!==state.Count||newLast!==state.Last; state.Count=newCount;state.Last=newLast;combos.set(player,state);
   if(changed){PlayerStateService.set(player,["ComboCount"],newCount);PlayerStateService.set(player,["ComboExpiresAt"],newLast+window);}
   comboBonusMultiplier=comboMultiplier(state.Count,comboBonus(getUpgradeLevel(data,"ComboPower")),comboCap(getUpgradeLevel(data,"ComboSpeed")));
  }
  let perClick=clickMultiplier(
   data.Rebirths,
   getUpgradeLevel(data,"ClickPower"),
   data.Pets??[],
   comboBonusMultiplier,
  );
  if(manual&&math.random()<critChance(getUpgradeLevel(data,"CritChance"))){perClick*=critMultiplier(getUpgradeLevel(data,"CritPower"));crit=true;}
  if(manual&&math.random()<gemFindChance(getUpgradeLevel(data,"GemFinder")))gemFind=gemFindAmount(data.Rebirths);
  const total=perClick*count; const gained=total>0; const changes:Array<[Path,number]>=[[["ClickCount"],count]];
  if(gained)changes.push([["Clicks"],total]);if(gained&&crit)changes.push([["CritCount"],1]);if(gained&&gemFind>0)changes.push([["Gems"],gemFind]);
  PlayerDataService.incrementMany(player,changes);
  if(gained){Network.fireClient("ClickPopup",player,total,!manual,crit);}
  if(gained&&crit)Network.fireClient("CritClick",player,total);
  return total;
 },
};
