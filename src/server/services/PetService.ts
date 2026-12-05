import { HttpService, TweenService, Workspace } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { PlayerDataService } from "./PlayerDataService";
import { EGGS, getEgg, rollPet, MAX_EQUIPPED_PETS, HATCH_COUNTS, getPet } from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";

const EGG_FOLDER = "PetEggs";
const INVENTORY_LIMIT = 200;
const PROMPT_DISTANCE = 12;
const HATCH_KEYS = [Enum.KeyCode.E, Enum.KeyCode.F, Enum.KeyCode.G];

function getEggPart(id: string): BasePart | undefined {
 const folder = Workspace.FindFirstChild(EGG_FOLDER);
 const part = folder?.FindFirstChild(id + "Egg");
 return part?.IsA("BasePart") ? part : undefined;
}

function isNearEgg(player: Player, eggId: string): boolean {
 const part = getEggPart(eggId);
 const character = player.Character;
 const root = character?.FindFirstChild("HumanoidRootPart") as BasePart | undefined;
 if (!part || !root || !part.IsDescendantOf(Workspace)) return false;
 return root.Position.sub(part.Position).Magnitude <= PROMPT_DISTANCE + 2;
}

function animateEgg(id: string) {
 const egg = getEggPart(id);
 if (!egg) return;
 const original = egg.CFrame;
 task.spawn(() => {
  for (let i = 0; i < 8; i++) {
   if (!egg.Parent) return;
   const angle = math.rad(i % 2 === 0 ? 13 : -13);
   const tween = TweenService.Create(egg, new TweenInfo(0.1, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
    CFrame: original.ToWorldSpace(CFrame.Angles(0, 0, angle)),
   });
   tween.Play();
   tween.Completed.Wait();
  }
  if (egg.Parent) {
   const finish = TweenService.Create(egg, new TweenInfo(0.2, Enum.EasingStyle.Elastic), { CFrame: original });
   finish.Play();
  }
 });
}

function createEggs() {
 let folder = Workspace.FindFirstChild(EGG_FOLDER) as Folder | undefined;
 if (folder) return;
 folder = new Instance("Folder");
 folder.Name = EGG_FOLDER;
 folder.Parent = Workspace;
 const spawn = Workspace.FindFirstChildWhichIsA("SpawnLocation", true) as SpawnLocation | undefined;
 const origin = spawn?.Position ?? Vector3.zero;

 for (let i = 0; i < EGGS.size(); i++) {
  const egg = EGGS[i];
  const part = new Instance("Part");
  part.Name = egg.Id + "Egg";
  part.Shape = Enum.PartType.Ball;
  part.Size = new Vector3(3.2, 4, 3.2);
  part.Position = new Vector3(origin.X + (i - 1) * 7, origin.Y + 3, origin.Z + 8);
  part.Anchored = true;
  part.CanCollide = true;
  part.Material = Enum.Material.SmoothPlastic;
  part.Color = egg.Color;
  part.Parent = folder;

  for (let index = 0; index < HATCH_COUNTS.size(); index++) {
   const count = HATCH_COUNTS[index];
   const prompt = new Instance("ProximityPrompt");
   prompt.Name = "Hatch" + count;
   prompt.ActionText = "Open x" + count;
   prompt.ObjectText = egg.Name + " • " + egg.Price * count + " clicks";
   prompt.KeyboardKeyCode = HATCH_KEYS[index];
   prompt.HoldDuration = 0;
   prompt.MaxActivationDistance = PROMPT_DISTANCE;
   prompt.RequiresLineOfSight = false;
   prompt.Parent = part;
   prompt.Triggered.Connect(player => {
    Network.fireClient("PetEggOpened", player, egg.Id, count);
   });
  }

  const billboard = new Instance("BillboardGui");
  billboard.Size = new UDim2(0, 240, 0, 52);
  billboard.StudsOffset = new Vector3(0, 3.2, 0);
  billboard.AlwaysOnTop = true;
  billboard.Parent = part;
  const label = new Instance("TextLabel");
  label.Size = UDim2.fromScale(1, 1);
  label.BackgroundTransparency = 1;
  label.Text = egg.Name + "\n" + egg.Price + " clicks";
  label.TextColor3 = Color3.fromRGB(255, 255, 255);
  label.TextStrokeTransparency = 0.2;
  label.TextScaled = true;
  label.Font = Enum.Font.GothamBold;
  label.Parent = billboard;
 }
}

function sendResult(player: Player, success: boolean, message: string, pets: PetRecord[] = []) {
 Network.fireClient("PetHatchResult", player, success, message, pets);
}

function copyInventory(dataPets: PetRecord[]): PetRecord[] {
 const result: PetRecord[] = [];
 for (const pet of dataPets) {
  result.push({ Id: pet.Id, PetId: pet.PetId, AcquiredAt: pet.AcquiredAt, Equipped: pet.Equipped });
 }
 return result;
}

export const PetService: ServiceModule & {
 hatch(player: Player, eggId: string, count: number): void;
 setEquipped(player: Player, instanceId: string, equipped: boolean): void;
 equipBest(player: Player): void;
 unequipAll(player: Player): void;
} = {
 Id: "PetService",
 DependsOn: ["PlayerDataService"],
 Init() {
  createEggs();
  Network.onServer("HatchPets", (player, eggId, count) => this.hatch(player, eggId, count));
  Network.onServer("SetPetEquipped", (player, instanceId, equipped) => this.setEquipped(player, instanceId, equipped));
  Network.onServer("EquipBestPets", player => this.equipBest(player));
  Network.onServer("UnequipAllPets", player => this.unequipAll(player));
 },
 hatch(player: Player, eggId: string, count: number) {
  const data = PlayerDataService.getData(player);
  const egg = getEgg(eggId);
  if (!data || !egg) return;
  if (!HATCH_COUNTS.includes(count as (typeof HATCH_COUNTS)[number])) return;
  if (!isNearEgg(player, eggId)) {
   sendResult(player, false, "Move closer to the egg.");
   return;
  }

  const inventory = copyInventory(data.Pets ?? []);
  if (inventory.size() + count > INVENTORY_LIMIT) {
   sendResult(player, false, "Pet inventory is full (200 pets).");
   return;
  }

  const cost = egg.Price * count;
  if (data.Clicks < cost) {
   sendResult(player, false, "Not enough clicks. Need " + cost + " clicks.");
   return;
  }

  animateEgg(eggId);
  const added: PetRecord[] = [];
  for (let i = 0; i < count; i++) {
   const definition = rollPet(egg);
   const record: PetRecord = {
    Id: HttpService.GenerateGUID(false),
    PetId: definition.Id,
    AcquiredAt: os.time(),
    Equipped: false,
   };
   inventory.push(record);
   added.push(record);
  }

  if (!PlayerDataService.set(player, ["Clicks"], data.Clicks - cost)) return;
  if (!PlayerDataService.set(player, ["Pets"], inventory)) {
   PlayerDataService.set(player, ["Clicks"], data.Clicks);
   return;
  }
  sendResult(player, true, "Hatched " + count + " pet(s)!", added);
 },
 setEquipped(player: Player, instanceId: string, equipped: boolean) {
  const data = PlayerDataService.getData(player);
  if (!data) return;
  const inventory = copyInventory(data.Pets ?? []);
  let equippedCount = 0;
  let target: PetRecord | undefined;
  for (const pet of inventory) {
   if (pet.Equipped) equippedCount++;
   if (pet.Id === instanceId) target = pet;
  }
  if (!target || target.Equipped === equipped) return;
  if (equipped && equippedCount >= MAX_EQUIPPED_PETS) return;
  target.Equipped = equipped;
  PlayerDataService.set(player, ["Pets"], inventory);
 },
 equipBest(player: Player) {
  const data = PlayerDataService.getData(player);
  if (!data) return;
  const inventory = copyInventory(data.Pets ?? []);
  inventory.sort((a, b) => {
   const aDef = getPet(a.PetId);
   const bDef = getPet(b.PetId);
   return (aDef?.Multiplier ?? 0) > (bDef?.Multiplier ?? 0);
  });
  for (let i = 0; i < inventory.size(); i++) inventory[i].Equipped = i < MAX_EQUIPPED_PETS;
  PlayerDataService.set(player, ["Pets"], inventory);
 },
 unequipAll(player: Player) {
  const data = PlayerDataService.getData(player);
  if (!data) return;
  const inventory = copyInventory(data.Pets ?? []);
  for (const pet of inventory) pet.Equipped = false;
  PlayerDataService.set(player, ["Pets"], inventory);
 },
};
