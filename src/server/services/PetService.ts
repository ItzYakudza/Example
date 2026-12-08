import { HttpService, Players, TweenService, Workspace } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { PlayerDataService } from "./PlayerDataService";
import {
 EGGS, getEgg, rollPet, rollVariant, MAX_EQUIPPED_PETS, MAX_PET_INVENTORY,
 HATCH_COUNTS, getPetMultiplier, SHINY_CHANCE, EGG_INTERACTION_DISTANCE, EGG_WORLD_LAYOUT,
} from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import { PetVisualSnapshot } from "shared/network/Events";
import { getGemShopOffer, getGemShopEgg } from "shared/config/GemShop";

const EGG_FOLDER = "PetEggs";

function getEggPart(id: string): BasePart | undefined {
 const folder = Workspace.FindFirstChild(EGG_FOLDER);
 const part = folder?.FindFirstChild(id + "Egg");
 return part?.IsA("BasePart") ? part : undefined;
}

function isNearEgg(player: Player, eggId: string): boolean {
 const part = getEggPart(eggId);
 const character = player.Character;
 const root = character?.FindFirstChild("HumanoidRootPart") as BasePart | undefined;
 return part !== undefined && root !== undefined && part.IsDescendantOf(Workspace) &&
  root.Position.sub(part.Position).Magnitude <= EGG_INTERACTION_DISTANCE;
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

function createEggBillboard(egg: BasePart, definition: (typeof EGGS)[number]) {
 const existing = egg.FindFirstChild("EggBillboard");
 if (existing) existing.Destroy();

 const billboard = new Instance("BillboardGui");
 billboard.Name = "EggBillboard";
 billboard.Adornee = egg;
 billboard.Size = UDim2.fromScale(4.8, 1.9);
 billboard.StudsOffset = new Vector3(0, 3.5, 0);
 billboard.AlwaysOnTop = true;
 billboard.LightInfluence = 0;
 billboard.MaxDistance = 35;
 billboard.Parent = egg;

 const panel = new Instance("Frame");
 panel.Name = "Panel";
 panel.Size = UDim2.fromScale(1, 1);
 panel.BackgroundColor3 = Color3.fromRGB(34, 39, 76);
 panel.BorderSizePixel = 0;
 panel.Parent = billboard;

 const aspect = new Instance("UIAspectRatioConstraint");
 aspect.AspectRatio = 2.52;
 aspect.DominantAxis = Enum.DominantAxis.Width;
 aspect.Parent = panel;

 const corner = new Instance("UICorner");
 corner.CornerRadius = new UDim(0.12, 0);
 corner.Parent = panel;

 const stroke = new Instance("UIStroke");
 stroke.Color = Color3.fromRGB(17, 20, 43);
 stroke.Thickness = 4;
 stroke.Parent = panel;

 const gradient = new Instance("UIGradient");
 gradient.Color = new ColorSequence(
  Color3.fromRGB(65, 75, 125),
  Color3.fromRGB(27, 31, 62),
 );
 gradient.Rotation = 90;
 gradient.Parent = panel;

 const accent = new Instance("Frame");
 accent.Name = "Accent";
 accent.Size = new UDim2(0.025, 0, 0.78, 0);
 accent.Position = new UDim2(0.045, 0, 0.11, 0);
 accent.BackgroundColor3 = definition.Color;
 accent.BorderSizePixel = 0;
 accent.Parent = panel;

 const accentCorner = new Instance("UICorner");
 accentCorner.CornerRadius = new UDim(1, 0);
 accentCorner.Parent = accent;

 const title = new Instance("TextLabel");
 title.Name = "EggName";
 title.Size = new UDim2(0.88, 0, 0.48, 0);
 title.Position = new UDim2(0.09, 0, 0.08, 0);
 title.BackgroundTransparency = 1;
 title.Text = string.upper(definition.Name) + " EGG";
 title.TextColor3 = Color3.fromRGB(255, 255, 255);
 title.TextSize = 30;
 title.Font = Enum.Font.FredokaOne;
 title.TextXAlignment = Enum.TextXAlignment.Left;
 title.TextYAlignment = Enum.TextYAlignment.Center;
 title.TextTruncate = Enum.TextTruncate.AtEnd;
 title.Parent = panel;

 const titleStroke = new Instance("UIStroke");
 titleStroke.Color = Color3.fromRGB(20, 20, 30);
 titleStroke.Thickness = 3;
 titleStroke.Parent = title;

 const divider = new Instance("Frame");
 divider.Name = "Divider";
 divider.Size = new UDim2(0.82, 0, 0.018, 0);
 divider.Position = new UDim2(0.09, 0, 0.57, 0);
 divider.BackgroundColor3 = Color3.fromRGB(115, 130, 185);
 divider.BackgroundTransparency = 0.25;
 divider.BorderSizePixel = 0;
 divider.Parent = panel;

 const price = new Instance("TextLabel");
 price.Name = "Price";
 price.Size = new UDim2(0.88, 0, 0.31, 0);
 price.Position = new UDim2(0.09, 0, 0.62, 0);
 price.BackgroundTransparency = 1;
 price.Text = tostring(definition.Price) + " CLICKS";
 price.TextColor3 = Color3.fromRGB(255, 225, 125);
 price.TextSize = 24;
 price.Font = Enum.Font.GothamBold;
 price.TextXAlignment = Enum.TextXAlignment.Left;
 price.TextYAlignment = Enum.TextYAlignment.Center;
 price.Parent = panel;

 const priceStroke = new Instance("UIStroke");
 priceStroke.Color = Color3.fromRGB(20, 20, 30);
 priceStroke.Thickness = 2;
 priceStroke.Parent = price;
}

function createEggs() {
 let folder = Workspace.FindFirstChild(EGG_FOLDER) as Folder | undefined;
 if (!folder) {
  folder = new Instance("Folder");
  folder.Name = EGG_FOLDER;
  folder.Parent = Workspace;
 }
 const spawn = Workspace.FindFirstChildWhichIsA("SpawnLocation", true) as SpawnLocation | undefined;
 const origin = spawn?.Position ?? Vector3.zero;

 for (let i = 0; i < EGGS.size(); i++) {
  const definition = EGGS[i];
  const existing = folder.FindFirstChild(definition.Id + "Egg");
  if (existing && existing.IsA("BasePart")) {
   createEggBillboard(existing, definition);
   continue;
  }
  const part = new Instance("Part");
  part.Name = definition.Id + "Egg";
  part.Shape = Enum.PartType.Ball;
  part.Size = EGG_WORLD_LAYOUT.Size;
  const centeredIndex = i - (EGGS.size() - 1) / 2;
  part.Position = new Vector3(
   origin.X + centeredIndex * EGG_WORLD_LAYOUT.HorizontalSpacing,
   origin.Y + EGG_WORLD_LAYOUT.HeightOffset,
   origin.Z + EGG_WORLD_LAYOUT.ForwardOffset,
  );
  part.Anchored = true;
  part.CanCollide = true;
  part.Material = Enum.Material.SmoothPlastic;
  part.Color = definition.Color;
  part.Parent = folder;
  createEggBillboard(part, definition);
 }
}

function getVisualSnapshot(player: Player): PetVisualSnapshot {
 const data = PlayerDataService.getData(player);
 const pets: PetRecord[] = [];
 if (data) {
  for (const pet of data.Pets ?? []) {
   if (pet.Equipped) pets.push({
    Id: pet.Id, PetId: pet.PetId, AcquiredAt: pet.AcquiredAt, Equipped: true,
    Variant: pet.Variant ?? "Normal", Shiny: pet.Shiny === true, Locked: pet.Locked === true,
   });
  }
 }
 return { UserId: player.UserId, Username: player.Name, Pets: pets };
}

function broadcastPlayerPets(player: Player) {
 const snapshot = getVisualSnapshot(player);
 Network.fireAllClients("PetVisualsUpdate", snapshot.UserId, snapshot.Username, snapshot.Pets);
}

function getAllVisualSnapshots(): PetVisualSnapshot[] {
 const snapshots: PetVisualSnapshot[] = [];
 for (const player of Players.GetPlayers()) snapshots.push(getVisualSnapshot(player));
 return snapshots;
}

function sendResult(player: Player, success: boolean, message: string, pets: PetRecord[] = []) {
 Network.fireClient("PetHatchResult", player, success, message, pets);
}

function copyInventory(pets: PetRecord[]): PetRecord[] {
 const result: PetRecord[] = [];
 for (const pet of pets) {
  result.push({
   Id: pet.Id,
   PetId: pet.PetId,
   AcquiredAt: pet.AcquiredAt,
   Equipped: pet.Equipped,
   Variant: pet.Variant ?? "Normal",
   Shiny: pet.Shiny === true,
   Locked: pet.Locked === true,
  });
 }
 return result;
}

export const PetService: ServiceModule & {
 hatch(player: Player, eggId: string, count: number): void;
 buyGemEgg(player: Player, offerId: string): void;
 setEquipped(player: Player, instanceId: string, equipped: boolean): void;
 setLocked(player: Player, instanceId: string, locked: boolean): void;
 deletePets(player: Player, instanceIds: string[]): void;
 equipBest(player: Player): void;
 unequipAll(player: Player): void;
} = {
 Id: "PetService",
 DependsOn: ["PlayerDataService"],
 Init() {
  createEggs();
  Network.onServer("HatchPets", (player, eggId, count) => this.hatch(player, eggId, count));
  Network.onServer("BuyGemEgg", (player, offerId) => this.buyGemEgg(player, offerId));
  Network.onServer("SetPetEquipped", (player, id, equipped) => this.setEquipped(player, id, equipped));
  Network.onServer("SetPetLocked", (player, id, locked) => this.setLocked(player, id, locked));
  Network.onServer("DeletePets", (player, ids) => this.deletePets(player, ids));
  Network.onServer("EquipBestPets", player => this.equipBest(player));
  Network.onServer("UnequipAllPets", player => this.unequipAll(player));
  Network.onServerInvoke("RequestPetVisuals", () => getAllVisualSnapshots());
 },

 PlayerAdded(player: Player) {
  task.defer(() => {
   if (!player.IsDescendantOf(Players)) return;
   for (const current of Players.GetPlayers()) broadcastPlayerPets(current);
  });
 },

 PlayerRemoving(player: Player) {
  Network.fireAllClients("PetVisualsUpdate", player.UserId, player.Name, []);
 },

 hatch(player: Player, eggId: string, count: number) {
  const data = PlayerDataService.getData(player);
  const egg = getEgg(eggId);
  if (!data || !egg || !HATCH_COUNTS.includes(count as (typeof HATCH_COUNTS)[number])) return;
  if (!isNearEgg(player, eggId)) {
   sendResult(player, false, "Move closer to the egg.");
   return;
  }

  const inventory = copyInventory(data.Pets ?? []);
  if (inventory.size() + count > MAX_PET_INVENTORY) {
   sendResult(player, false, "Pet inventory is full.");
   return;
  }

  const cost = egg.Price * count;
  if (data.Clicks < cost) {
   sendResult(player, false, "Not enough clicks. Need " + cost + " clicks.");
   return;
  }

  const added: PetRecord[] = [];
  for (let i = 0; i < count; i++) {
   const definition = rollPet(egg);
   const record: PetRecord = {
    Id: HttpService.GenerateGUID(false),
    PetId: definition.Id,
    AcquiredAt: os.time(),
    Equipped: false,
    Variant: rollVariant(),
    Shiny: math.random() * 100 < SHINY_CHANCE,
    Locked: false,
   };
   inventory.push(record);
   added.push(record);
  }

  if (!PlayerDataService.set(player, ["Clicks"], data.Clicks - cost)) {
   sendResult(player, false, "Purchase failed. Try again.");
   return;
  }
  if (!PlayerDataService.set(player, ["Pets"], inventory)) {
   PlayerDataService.set(player, ["Clicks"], data.Clicks);
   sendResult(player, false, "Purchase failed. Try again.");
   return;
  }

  animateEgg(eggId);
  broadcastPlayerPets(player);
  sendResult(player, true, "Hatched " + count + " pet(s)!", added);
 },

 buyGemEgg(player: Player, offerId: string) {
  const data = PlayerDataService.getData(player);
  const offer = getGemShopOffer(offerId);
  const egg = offer ? getGemShopEgg(offer) : undefined;
  if (!data || !offer || !egg) {
   Network.fireClient("ShopPurchaseResult", player, false, "This offer is unavailable.");
   return;
  }

  const inventory = copyInventory(data.Pets ?? []);
  if (inventory.size() >= MAX_PET_INVENTORY) {
   Network.fireClient("ShopPurchaseResult", player, false, "Pet inventory is full.");
   return;
  }
  if (data.Gems < offer.Price) {
   Network.fireClient("ShopPurchaseResult", player, false, "Not enough gems.");
   return;
  }

  const definition = rollPet(egg);
  const pet: PetRecord = {
   Id: HttpService.GenerateGUID(false),
   PetId: definition.Id,
   AcquiredAt: os.time(),
   Equipped: false,
   Variant: rollVariant(),
   Shiny: math.random() * 100 < SHINY_CHANCE,
   Locked: false,
  };
  inventory.push(pet);

  if (!PlayerDataService.set(player, ["Gems"], data.Gems - offer.Price)) {
   Network.fireClient("ShopPurchaseResult", player, false, "Purchase failed. Try again.");
   return;
  }
  if (!PlayerDataService.set(player, ["Pets"], inventory)) {
   PlayerDataService.set(player, ["Gems"], data.Gems);
   Network.fireClient("ShopPurchaseResult", player, false, "Purchase failed. Try again.");
   return;
  }

  broadcastPlayerPets(player);
  Network.fireClient("ShopPurchaseResult", player, true, "You received " + definition.Name + "!");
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
  if (PlayerDataService.set(player, ["Pets"], inventory)) broadcastPlayerPets(player);
 },

 setLocked(player: Player, instanceId: string, locked: boolean) {
  const data = PlayerDataService.getData(player);
  if (!data) return;
  const inventory = copyInventory(data.Pets ?? []);
  const target = inventory.find(pet => pet.Id === instanceId);
  if (!target || target.Locked === locked) return;
  target.Locked = locked;
  if (PlayerDataService.set(player, ["Pets"], inventory)) broadcastPlayerPets(player);
 },

 deletePets(player: Player, instanceIds: string[]) {
  const data = PlayerDataService.getData(player);
  if (!data || instanceIds.size() === 0 || instanceIds.size() > MAX_PET_INVENTORY) return;
  const selected = new Set<string>();
  for (const id of instanceIds) selected.add(id);
  const inventory = copyInventory(data.Pets ?? []);
  const kept: PetRecord[] = [];
  let removed = 0;
  for (const pet of inventory) {
   if (selected.has(pet.Id) && !pet.Locked && !pet.Equipped) {
    removed++;
   } else {
    kept.push(pet);
   }
  }
  if (removed > 0 && PlayerDataService.set(player, ["Pets"], kept)) broadcastPlayerPets(player);
 },

 equipBest(player: Player) {
  const data = PlayerDataService.getData(player);
  if (!data) return;
  const inventory = copyInventory(data.Pets ?? []);
  inventory.sort((a, b) => getPetMultiplier(a) > getPetMultiplier(b));
  for (let i = 0; i < inventory.size(); i++) inventory[i].Equipped = i < MAX_EQUIPPED_PETS;
  if (PlayerDataService.set(player, ["Pets"], inventory)) broadcastPlayerPets(player);
 },

 unequipAll(player: Player) {
  const data = PlayerDataService.getData(player);
  if (!data) return;
  const inventory = copyInventory(data.Pets ?? []);
  for (const pet of inventory) pet.Equipped = false;
  if (PlayerDataService.set(player, ["Pets"], inventory)) broadcastPlayerPets(player);
 },
};
