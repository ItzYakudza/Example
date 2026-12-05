import { TweenService } from "@rbxts/services";
import { create, effect, source } from "@rbxts/vide";
import { PetController } from "client/controllers/PetController";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { EGGS, getEgg, getPet, HATCH_COUNTS, PetRarity, equippedPetMultiplier } from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import { formatCompact } from "shared/utils/FormatNumber";

const RARITY_COLORS:Record<PetRarity,Color3>={
 Common:Color3.fromRGB(145,155,180),Uncommon:Color3.fromRGB(80,205,120),
 Rare:Color3.fromRGB(70,160,245),Epic:Color3.fromRGB(185,95,245),
 Legendary:Color3.fromRGB(255,185,55),
};

function label(text:string|(()=>string),size:number,color:Color3,order:number,height=34){
 return create("TextLabel")({
  Size:new UDim2(1,0,0,height),LayoutOrder:order,BackgroundTransparency:1,
  Text:text,TextSize:size,FontFace:Theme.fonts.display,TextColor3:color,
  TextWrapped:true,
  [0]:create("UIStroke")({Color:Color3.fromRGB(20,20,30),Thickness:2,LineJoinMode:Enum.LineJoinMode.Bevel}),
 });
}

export function PetsPanel(){
 const open=UiStore.isOpen("pets");
 const pets=PlayerDataStore.get<PetRecord[]>(["Pets"]);
 const clicks=PlayerDataStore.get<number>(["Clicks"]);
 const reveal=source("Choose an egg and hatch your first pet!");
 const eggFrame=create("Frame")({
  Name:"EggPreview",Size:UDim2.fromOffset(118,118),LayoutOrder:2,
  BackgroundColor3:()=>getEgg(PetController.selectedEgg())?.Color??Color3.fromRGB(90,190,110),
  BorderSizePixel:0,
  [0]:create("UICorner")({CornerRadius:new UDim(1,0)}),
  [1]:create("UIStroke")({Color:Color3.fromRGB(20,20,35),Thickness:5}),
  [3]:create("TextLabel")({Size:UDim2.fromScale(1,1),BackgroundTransparency:1,Text:"🥚",TextSize:76,FontFace:Theme.fonts.display}),
 });
 effect(()=>{
  const version=PetController.resultVersion();
  if(version<=0)return;
  task.spawn(()=>{
   const tween=TweenService.Create(eggFrame,new TweenInfo(0.85,Enum.EasingStyle.Elastic,Enum.EasingDirection.Out),{Rotation:720});
   tween.Play();tween.Completed.Wait();eggFrame.Rotation=0;
   const records=PetController.resultPets();
   if(records.size()>0){
    const names:string[]=[];
    for(const record of records){const pet=getPet(record.PetId);if(pet)names.push(pet.Emoji+" "+pet.Name+" (x"+pet.Multiplier.toString()+")");}
    reveal(names.join("   •   "));
   }else reveal(PetController.resultMessage());
  });
 });

 const eggButtons:Instance[]=[];
 for(let i=0;i<EGGS.size();i++){
  const egg=EGGS[i];
  eggButtons.push(SimButton({
   name:egg.Id+"Select",text:egg.Name+"\n"+formatCompact(egg.Price)+" clicks",
   size:new UDim2(0,270,0,66),layoutOrder:i+1,color:egg.Color,textSize:22,
   onClick:()=>PetController.openEgg(egg.Id),
  }));
 }

 const hatchButtons:Instance[]=[];
 for(const count of HATCH_COUNTS){
  hatchButtons.push(SimButton({
   name:"HatchX"+count,text:"OPEN x"+count,size:new UDim2(0,250,0,62),
   layoutOrder:count,color:Color3.fromRGB(70,190,115),textSize:28,
   disabled:()=>PetController.busy()||(clicks()??0)<(getEgg(PetController.selectedEgg())?.Price??0)*count,
   onClick:()=>{reveal("The egg is shaking...");PetController.hatch(count);},
  }));
 }

 const inventoryCards:Instance[]=[];
 for(let index=0;index<200;index++){
  const cardIndex=index;
  inventoryCards.push(create("Frame")({
   Name:"PetSlot"+index,BackgroundColor3:Color3.fromRGB(30,34,65),BorderSizePixel:0,
   Visible:()=>cardIndex<(pets()?.size()??0),
   [0]:create("UICorner")({CornerRadius:new UDim(0,12)}),
   [1]:create("UIStroke")({Color:Color3.fromRGB(15,17,35),Thickness:2}),
   [2]:create("TextLabel")({
    Size:new UDim2(1,-8,0,46),Position:UDim2.fromOffset(4,3),BackgroundTransparency:1,
    Text:()=>{
     const record=pets()?.[cardIndex];if(!record)return "";
     const def=getPet(record.PetId);return def?def.Emoji+" "+def.Name+"  x"+def.Multiplier.toString():"Unknown Pet";
    },
    TextSize:18,TextWrapped:true,FontFace:Theme.fonts.bold,TextColor3:()=>{
     const record=pets()?.[cardIndex];const def=record?getPet(record.PetId):undefined;
     return def?RARITY_COLORS[def.Rarity]:Color3.fromRGB(255,255,255);
    },
   }),
   [3]:create("TextButton")({
    Size:new UDim2(1,-12,0,30),Position:new UDim2(0,6,1,-34),
    BackgroundColor3:()=>pets()?.[cardIndex]?.Equipped?Color3.fromRGB(190,105,65):Color3.fromRGB(65,155,105),
    Text:()=>pets()?.[cardIndex]?.Equipped?"UNEQUIP":"EQUIP",
    TextColor3:Color3.fromRGB(255,255,255),TextSize:16,FontFace:Theme.fonts.display,
    AutoButtonColor:false,
    Activated:()=>{
     const record=pets()?.[cardIndex];if(!record)return;
     let equippedCount=0;for(const pet of pets()??[])if(pet.Equipped)equippedCount++;
     if(!record.Equipped&&equippedCount>=3){reveal("You can equip up to 3 pets.");return;}
     PetController.setEquipped(record.Id,!record.Equipped);
    },
    [0]:create("UICorner")({CornerRadius:new UDim(0,8)}),
   }),
  }));
 }

 const eggSelectionKids:Record<number,Instance>={[0]:create("UIListLayout")({FillDirection:Enum.FillDirection.Horizontal,Padding:new UDim(0,12),HorizontalAlignment:Enum.HorizontalAlignment.Center,VerticalAlignment:Enum.VerticalAlignment.Center})};
 for(let i=0;i<eggButtons.size();i++)eggSelectionKids[i+1]=eggButtons[i];
 const hatchKids:Record<number,Instance>={[0]:create("UIListLayout")({FillDirection:Enum.FillDirection.Horizontal,Padding:new UDim(0,14),HorizontalAlignment:Enum.HorizontalAlignment.Center,VerticalAlignment:Enum.VerticalAlignment.Center})};
 for(let i=0;i<hatchButtons.size();i++)hatchKids[i+1]=hatchButtons[i];

 const inventory=create("ScrollingFrame")({
  Name:"Inventory",Size:new UDim2(1,0,0,230),LayoutOrder:6,
  BackgroundColor3:Color3.fromRGB(17,19,40),BorderSizePixel:0,
  ScrollBarThickness:8,CanvasSize:UDim2.fromOffset(0,0),AutomaticCanvasSize:Enum.AutomaticSize.Y,
  [0]:create("UICorner")({CornerRadius:new UDim(0,14)}),
  [1]:create("UIPadding")({PaddingTop:new UDim(0,10),PaddingLeft:new UDim(0,10),PaddingRight:new UDim(0,10),PaddingBottom:new UDim(0,10)}),
  [2]:create("UIGridLayout")({CellSize:UDim2.fromOffset(170,82),CellPadding:UDim2.fromOffset(8,8),SortOrder:Enum.SortOrder.LayoutOrder}),
 });
 for(let i=0;i<inventoryCards.size();i++)(inventoryCards[i] as Frame).LayoutOrder=i;
 for(const card of inventoryCards)card.Parent=inventory;

 return Window({
  name:"PetsPanel",title:"PETS",size:UDim2.fromOffset(940,800),visible:open,onClose:()=>UiStore.close(),
  children:[
   create("Frame")({Name:"EggSelection",Size:new UDim2(1,0,0,66),LayoutOrder:1,BackgroundTransparency:1,...eggSelectionKids}),
   eggFrame,
   label(()=>{const egg=getEgg(PetController.selectedEgg());return egg?egg.Name+"  •  "+formatCompact(egg.Price)+" clicks per egg":"Select an egg";},24,Color3.fromRGB(255,230,140),3),
   create("Frame")({Name:"HatchButtons",Size:new UDim2(1,0,0,62),LayoutOrder:4,BackgroundTransparency:1,...hatchKids}),
   label(reveal,18,Color3.fromRGB(255,255,255),5,70),
   label(()=> "INVENTORY  •  "+(pets()?.size()??0)+"/200   •   EQUIPPED "+(()=>{let n=0;for(const p of pets()??[])if(p.Equipped)n++;return n;})()+"/3   •   CLICK BONUS x"+string.format("%.2f",equippedPetMultiplier(pets()??[])),22,Color3.fromRGB(255,220,110),6),
   inventory,
  ],
 });
}
