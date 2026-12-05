import { source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PetRecord } from "shared/data/PlayerData";
import { UiStore } from "client/ui/stores/UiStore";

const selectedEgg=source("Forest");
const busy=source(false);
const resultPets=source<PetRecord[]>([]);
const resultMessage=source("");
const resultVersion=source(0);

export const PetController:ServiceModule&{
 selectedEgg:typeof selectedEgg; busy:typeof busy; resultPets:typeof resultPets;
 resultMessage:typeof resultMessage; resultVersion:typeof resultVersion;
 openEgg(id:string):void; hatch(count:number):void; setEquipped(id:string,equipped:boolean):void;
}={
 Id:"PetController",
 selectedEgg,busy,resultPets,resultMessage,resultVersion,
 Init(){
  Network.onClient("PetEggOpened",id=>this.openEgg(id));
  Network.onClient("PetHatchResult",(success,message,pets)=>{
   busy(false);resultMessage(message);resultPets(pets);resultVersion(resultVersion()+1);
  });
 },
 openEgg(id:string){selectedEgg(id);resultMessage("");UiStore.open("pets");},
 hatch(count:number){
  if(busy())return;
  busy(true);resultMessage("The egg is shaking...");resultPets([]);
  Network.fireServer("HatchPets",selectedEgg(),count);
  task.delay(3,()=>{
   if(!busy())return;
   busy(false);resultMessage("Request timed out. Please try again.");resultVersion(resultVersion()+1);
  });
 },
 setEquipped(id:string,equipped:boolean){Network.fireServer("SetPetEquipped",id,equipped);},
};
