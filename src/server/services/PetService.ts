import { HttpService, Workspace } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { PlayerDataService } from "./PlayerDataService";
import { EGGS, getEgg, rollPet, MAX_EQUIPPED_PETS } from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";

const EGG_FOLDER = "PetEggs";

function createEggs() {
 let folder=Workspace.FindFirstChild(EGG_FOLDER) as Folder|undefined;
 if(folder)return;
 folder=new Instance("Folder");folder.Name=EGG_FOLDER;folder.Parent=Workspace;
 const spawn=Workspace.FindFirstChildWhichIsA("SpawnLocation",true) as SpawnLocation|undefined;
 const origin=spawn?.Position??Vector3.zero;
 for(let i=0;i<EGGS.size();i++){
  const egg=EGGS[i];const part=new Instance("Part");
  part.Name=egg.Id+"Egg";part.Shape=Enum.PartType.Ball;part.Size=new Vector3(3.2,4,3.2);
  part.Position=new Vector3(origin.X+(i-1)*7,origin.Y+3,origin.Z+8);part.Anchored=true;part.CanCollide=true;
  part.Material=Enum.Material.SmoothPlastic;part.Color=egg.Color;part.Parent=folder;
  const prompt=new Instance("ProximityPrompt");prompt.ActionText="Open";prompt.ObjectText=egg.Name;
  prompt.HoldDuration=0;prompt.MaxActivationDistance=12;prompt.RequiresLineOfSight=false;prompt.Parent=part;
  prompt.Triggered.Connect(player=>Network.fireClient("PetEggOpened",player,egg.Id));
  const billboard=new Instance("BillboardGui");billboard.Size=new UDim2(0,220,0,48);
  billboard.StudsOffset=new Vector3(0,3.2,0);billboard.AlwaysOnTop=true;billboard.Parent=part;
  const label=new Instance("TextLabel");label.Size=UDim2.fromScale(1,1);label.BackgroundTransparency=1;
  label.Text=egg.Name+"  •  "+egg.Price+" clicks";label.TextColor3=Color3.fromRGB(255,255,255);
  label.TextStrokeTransparency=0.25;label.TextScaled=true;label.Font=Enum.Font.GothamBold;label.Parent=billboard;
 }
}

function sendResult(player:Player,success:boolean,message:string,pets:PetRecord[]=[]){
 Network.fireClient("PetHatchResult",player,success,message,pets);
}

export const PetService:ServiceModule&{hatch(player:Player,eggId:string,count:number):void;setEquipped(player:Player,instanceId:string,equipped:boolean):void}={
 Id:"PetService",DependsOn:["PlayerDataService"],
 Init(){
  createEggs();
  Network.onServer("HatchPets",(player,eggId,count)=>this.hatch(player,eggId,count));
  Network.onServer("SetPetEquipped",(player,instanceId,equipped)=>this.setEquipped(player,instanceId,equipped));
 },
 hatch(player:Player,eggId:string,count:number){
  const data=PlayerDataService.getData(player);const egg=getEgg(eggId);
  if(!data||!egg)return;
  if(count!==1&&count!==3&&count!==8)return;
  const cost=egg.Price*count;
  if(data.Clicks<cost){sendResult(player,false,"Not enough clicks. Need "+cost.toString()+" clicks.");return;}
  const inventory:PetRecord[]=[];
  for(const pet of data.Pets??[])inventory.push({Id:pet.Id,PetId:pet.PetId,AcquiredAt:pet.AcquiredAt,Equipped:pet.Equipped});
  if(inventory.size()+count>200){sendResult(player,false,"Pet inventory is full (200 pets).");return;}
  PlayerDataService.set(player,["Clicks"],data.Clicks-cost);
  const added:PetRecord[]=[];
  for(let i=0;i<count;i++){
   const definition=rollPet(egg);
   const record:PetRecord={Id:HttpService.GenerateGUID(false),PetId:definition.Id,AcquiredAt:os.time(),Equipped:false};
   inventory.push(record);added.push(record);
  }
  PlayerDataService.set(player,["Pets"],inventory);
  sendResult(player,true,"Hatched "+count.toString()+" pet(s)!",added);
 },
 setEquipped(player:Player,instanceId:string,equipped:boolean){
  const data=PlayerDataService.getData(player);if(!data)return;
  const inventory:PetRecord[]=[];
  let found=false;let equippedCount=0;
  for(const pet of data.Pets??[]){
   const copy:PetRecord={Id:pet.Id,PetId:pet.PetId,AcquiredAt:pet.AcquiredAt,Equipped:pet.Equipped};
   inventory.push(copy);if(copy.Equipped)equippedCount++;if(copy.Id===instanceId)found=true;
  }
  if(!found)return;
  let target:PetRecord|undefined;
  for(const pet of inventory){if(pet.Id===instanceId){target=pet;break;}}
  if(!target)return;
  if(equipped&&!target.Equipped&&equippedCount>=MAX_EQUIPPED_PETS)return;
  target.Equipped=equipped;
  PlayerDataService.set(player,["Pets"],inventory);
 },
};
