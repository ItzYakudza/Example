import { Debris, Players, ReplicatedStorage, RunService, TweenService, UserInputService, Workspace } from "@rbxts/services";
import { source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PetRecord } from "shared/data/PlayerData";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { getPet, getEgg, getPetChance, getPetMultiplier, PetRarity, HATCH_COUNTS, VARIANT_CHANCES, SHINY_CHANCE } from "shared/config/Pets";

const selectedEgg = source("Forest");
const busy = source(false);
const resultPets = source<PetRecord[]>([]);
const resultMessage = source("");
const resultVersion = source(0);
const autoHatch = source(false);

const RARITY_COLORS: Record<PetRarity, Color3> = {
 Common: Color3.fromRGB(155, 165, 185),
 Uncommon: Color3.fromRGB(80, 205, 120),
 Rare: Color3.fromRGB(75, 160, 245),
 Epic: Color3.fromRGB(185, 100, 245),
 Legendary: Color3.fromRGB(255, 190, 65),
};
const HATCH_KEYS = [Enum.KeyCode.E, Enum.KeyCode.F, Enum.KeyCode.G];
const HATCH_BUTTON_COLORS = [
 [Color3.fromRGB(74, 205, 116), Color3.fromRGB(35, 145, 78)],
 [Color3.fromRGB(70, 165, 245), Color3.fromRGB(42, 105, 205)],
 [Color3.fromRGB(185, 115, 255), Color3.fromRGB(112, 65, 195)],
];
const NEAR_DISTANCE = 22;
const billboards = new Map<string, BillboardGui>();
const followerPool = new Map<string, Instance[]>();
const activeFollowers: Array<{ Key: string; Instance: Instance; RecordId: string }> = [];
let requestId = 0;
let autoLoopId = 0;
let lastFollowerSync = 0;
let lastFollowerUpdate = 0;

function findEggPart(id: string): BasePart | undefined {
 const folder = Workspace.FindFirstChild("PetEggs");
 const part = folder?.FindFirstChild(id + "Egg");
 return part?.IsA("BasePart") ? part : undefined;
}

function addCorner(parent: Instance, radius: number) {
 const corner = new Instance("UICorner");
 corner.CornerRadius = new UDim(0, radius);
 corner.Parent = parent;
}

function addStroke(parent: Instance, color: Color3, thickness: number) {
 const stroke = new Instance("UIStroke");
 stroke.Color = color;
 stroke.Thickness = thickness;
 stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
 stroke.Parent = parent;
}

function addGradient(parent: Instance, top: Color3, bottom: Color3, rotation = 90) {
 const gradient = new Instance("UIGradient");
 gradient.Color = new ColorSequence(top, bottom);
 gradient.Rotation = rotation;
 gradient.Parent = parent;
}

function makeEggButton(parent: Instance, eggId: string, count: number, index: number, price: number) {
 const button = new Instance("TextButton");
 button.Name = "HatchX" + count;
 button.Size = new UDim2(0, 112, 0, 70);
 button.Position = new UDim2(0, 12 + index * 120, 0, 158);
 button.BackgroundColor3 = HATCH_BUTTON_COLORS[index][0];
 button.BorderSizePixel = 0;
 button.AutoButtonColor = false;
 button.Text = "";
 button.ZIndex = 3;
 button.Parent = parent;
 addCorner(button, 13);
 addStroke(button, Color3.fromRGB(20, 25, 45), 3);
 addGradient(button, HATCH_BUTTON_COLORS[index][0], HATCH_BUTTON_COLORS[index][1]);

 const key = new Instance("TextLabel");
 key.Name = "KeyHint";
 key.Size = new UDim2(0, 23, 0, 21);
 key.Position = new UDim2(0, 7, 0, 6);
 key.BackgroundColor3 = Color3.fromRGB(20, 25, 45);
 key.BackgroundTransparency = 0.12;
 key.BorderSizePixel = 0;
 key.Text = index === 0 ? "E" : index === 1 ? "F" : "G";
 key.TextColor3 = Color3.fromRGB(255, 255, 255);
 key.TextSize = 14;
 key.Font = Enum.Font.GothamBlack;
 key.ZIndex = 4;
 key.Parent = button;
 addCorner(key, 6);

 const label = new Instance("TextLabel");
 label.Name = "ButtonLabel";
 label.Size = new UDim2(1, -8, 1, -5);
 label.Position = new UDim2(0, 4, 0, 3);
 label.BackgroundTransparency = 1;
 label.Text = "OPEN x" + count + "\n" + price + " CLICKS";
 label.TextColor3 = Color3.fromRGB(255, 255, 255);
 label.TextStrokeColor3 = Color3.fromRGB(20, 25, 40);
 label.TextStrokeTransparency = 0.35;
 label.TextSize = 15;
 label.TextWrapped = true;
 label.Font = Enum.Font.GothamBlack;
 label.ZIndex = 3;
 label.Parent = button;

 button.MouseEnter.Connect(() => {
  TweenService.Create(button, new TweenInfo(0.12), {
   Size: new UDim2(0, 116, 0, 73),
   Position: new UDim2(0, 10 + index * 120, 0, 156),
  }).Play();
 });
 button.MouseLeave.Connect(() => {
  TweenService.Create(button, new TweenInfo(0.12), {
   Size: new UDim2(0, 112, 0, 70),
   Position: new UDim2(0, 12 + index * 120, 0, 158),
  }).Play();
 });
 button.Activated.Connect(() => {
  if (!busy()) {
   selectedEgg(eggId);
   PetController.hatch(count);
  }
 });
}

function createEggBillboard(part: BasePart) {
 const eggId = string.gsub(part.Name, "Egg$", "")[0];
 const egg = getEgg(eggId);
 if (!egg || billboards.has(eggId)) return;

 const billboard = new Instance("BillboardGui");
 billboard.Name = eggId + "HatchBillboard";
 billboard.Adornee = part;
 billboard.Size = new UDim2(0, 384, 0, 242);
 billboard.StudsOffsetWorldSpace = new Vector3(0, 5.2, 0);
 billboard.AlwaysOnTop = true;
 billboard.LightInfluence = 0;
 billboard.MaxDistance = 32;
 billboard.Enabled = false;
 billboard.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
 billboard.Parent = Players.LocalPlayer.WaitForChild("PlayerGui");
 billboards.set(eggId, billboard);

 const panel = new Instance("Frame");
 panel.Name = "Container";
 panel.Size = UDim2.fromScale(1, 1);
 panel.BackgroundColor3 = Color3.fromRGB(48, 65, 112);
 panel.BorderSizePixel = 0;
 panel.Parent = billboard;
 addCorner(panel, 19);
 addStroke(panel, Color3.fromRGB(17, 22, 43), 5);
 addGradient(panel, Color3.fromRGB(87, 116, 190), Color3.fromRGB(34, 43, 82));

 const accent = new Instance("Frame");
 accent.Name = "Accent";
 accent.Size = new UDim2(1, -14, 0, 7);
 accent.Position = new UDim2(0, 7, 0, 7);
 accent.BackgroundColor3 = egg.Color;
 accent.BorderSizePixel = 0;
 accent.Parent = panel;
 addCorner(accent, 5);
 addGradient(accent, Color3.fromRGB(255, 255, 255), egg.Color, 0);

 const title = new Instance("TextLabel");
 title.Name = "EggTitle";
 title.Size = new UDim2(1, -24, 0, 34);
 title.Position = new UDim2(0, 12, 0, 15);
 title.BackgroundTransparency = 1;
 title.Text = string.upper(egg.Name);
 title.TextColor3 = Color3.fromRGB(255, 255, 255);
 title.TextStrokeColor3 = Color3.fromRGB(17, 22, 43);
 title.TextStrokeTransparency = 0.15;
 title.TextSize = 25;
 title.Font = Enum.Font.GothamBlack;
 title.Parent = panel;

 const subtitle = new Instance("TextLabel");
 subtitle.Name = "PriceHint";
 subtitle.Size = new UDim2(1, -124, 0, 22);
 subtitle.Position = new UDim2(0, 12, 0, 49);
 subtitle.BackgroundTransparency = 1;
 subtitle.Text = egg.Price + " CLICKS / HATCH";
 subtitle.TextColor3 = Color3.fromRGB(225, 233, 255);
 subtitle.TextSize = 13;
 subtitle.Font = Enum.Font.GothamBold;
 subtitle.Parent = panel;

 const chances = new Instance("TextLabel");
 chances.Name = "PetChances";
 chances.Size = new UDim2(1, -24, 0, 56);
 chances.Position = new UDim2(0, 12, 0, 76);
 chances.BackgroundTransparency = 1;
 chances.Text = egg.Pets.map(pet => pet.Name + " " + string.format("%.1f", getPetChance(egg, pet.Id)) + "%").join("  •  ") +
  "\nGold " + VARIANT_CHANCES.Gold + "%  •  Rainbow " + VARIANT_CHANCES.Rainbow + "%  •  Shiny " + SHINY_CHANCE + "%";
 chances.TextColor3 = Color3.fromRGB(235, 239, 255);
 chances.TextSize = 12;
 chances.TextWrapped = true;
 chances.Font = Enum.Font.GothamBold;
 chances.Parent = panel;

 for (let i = 0; i < HATCH_COUNTS.size(); i++) {
  const count = HATCH_COUNTS[i];
  makeEggButton(panel, eggId, count, i, egg.Price * count);
 }

 const autoButton = new Instance("TextButton");
 autoButton.Name = "AutoHatch";
 autoButton.Size = new UDim2(0, 92, 0, 24);
 autoButton.Position = new UDim2(1, -104, 0, 49);
 autoButton.BackgroundColor3 = Color3.fromRGB(235, 165, 65);
 autoButton.BorderSizePixel = 0;
 autoButton.Text = "AUTO: OFF";
 autoButton.TextColor3 = Color3.fromRGB(35, 35, 50);
 autoButton.TextSize = 13;
 autoButton.Font = Enum.Font.GothamBlack;
 autoButton.Parent = panel;
 addCorner(autoButton, 7);
 autoButton.Activated.Connect(() => {
  if (autoHatch()) PetController.stopAutoHatch();
  else {
   selectedEgg(eggId);
   PetController.startAutoHatch();
  }
  autoButton.Text = autoHatch() ? "AUTO: ON" : "AUTO: OFF";
  autoButton.BackgroundColor3 = autoHatch() ? Color3.fromRGB(80, 220, 125) : Color3.fromRGB(235, 165, 65);
 });
}

function updateEggBillboards() {
 const character = Players.LocalPlayer.Character;
 const root = character?.FindFirstChild("HumanoidRootPart") as BasePart | undefined;
 for (const [id, billboard] of billboards) {
  const part = findEggPart(id);
  const visible = root !== undefined && part !== undefined && root.Position.sub(part.Position).Magnitude <= NEAR_DISTANCE;
  if (billboard.Enabled !== visible) billboard.Enabled = visible;
 }
}

function setupEggBillboards() {
 task.spawn(() => {
  const folder = Workspace.WaitForChild("PetEggs", 30);
  if (!folder || !folder.IsA("Folder")) return;
  for (const child of folder.GetChildren()) if (child.IsA("BasePart")) createEggBillboard(child);
  folder.ChildAdded.Connect(child => {
   if (child.IsA("BasePart")) createEggBillboard(child);
  });
  while (Players.LocalPlayer.Parent) {
   updateEggBillboards();
   task.wait(0.12);
  }
 });
}

function revealPets(eggId: string, records: PetRecord[]) {
 const egg = findEggPart(eggId);
 const character = Players.LocalPlayer.Character;
 const root = character?.FindFirstChild("HumanoidRootPart") as BasePart | undefined;
 const origin = egg?.Position ?? root?.Position ?? Vector3.zero;
 for (let i = 0; i < records.size(); i++) {
  const record = records[i];
  const def = getPet(record.PetId);
  if (!def) continue;
  const orb = new Instance("Part");
  orb.Name = "LocalPetReveal";
  orb.Shape = Enum.PartType.Ball;
  orb.Size = new Vector3(1.7, 1.7, 1.7);
  orb.Anchored = true;
  orb.CanCollide = false;
  orb.Material = Enum.Material.Neon;
  orb.Color = record.Variant === "Rainbow" ? Color3.fromRGB(185, 110, 255)
   : record.Variant === "Gold" ? Color3.fromRGB(255, 195, 65) : RARITY_COLORS[def.Rarity];
  orb.Position = origin.add(new Vector3((i - (records.size() - 1) / 2) * 2.4, 1.5, 0));
  orb.Parent = Workspace;

  const billboard = new Instance("BillboardGui");
  billboard.Size = new UDim2(0, 190, 0, 76);
  billboard.StudsOffset = new Vector3(0, 1.8, 0);
  billboard.AlwaysOnTop = true;
  billboard.Parent = orb;
  const text = new Instance("TextLabel");
  text.Size = UDim2.fromScale(1, 1);
  text.BackgroundTransparency = 1;
  text.Text = def.Emoji + "\n" + (record.Variant !== "Normal" ? record.Variant + " " : "") +
   (record.Shiny ? "SHINY " : "") + def.Name + "  x" + getPetMultiplier(record);
  text.TextColor3 = Color3.fromRGB(255, 255, 255);
  text.TextStrokeTransparency = 0;
  text.TextScaled = true;
  text.Font = Enum.Font.GothamBold;
  text.Parent = billboard;

  const tween = TweenService.Create(orb, new TweenInfo(1.1, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
   Position: orb.Position.add(new Vector3(0, 4, 0)),
   Transparency: 1,
  });
  tween.Play();
  Debris.AddItem(orb, 2.5);
 }
}

function followerKey(record: PetRecord): string {
 return record.PetId + ":" + (record.Variant ?? "Normal") + ":" + (record.Shiny ? "S" : "N");
}

function getPivot(instance: Instance): CFrame {
 if (instance.IsA("Model")) return instance.GetPivot();
 if (instance.IsA("BasePart")) return instance.CFrame;
 return CFrame.identity;
}

function setPivot(instance: Instance, pivot: CFrame) {
 if (instance.IsA("Model")) instance.PivotTo(pivot);
 else if (instance.IsA("BasePart")) instance.CFrame = pivot;
}

function preparePet(instance: Instance) {
 const parts: BasePart[] = [];
 if (instance.IsA("BasePart")) parts.push(instance);
 for (const child of instance.GetDescendants()) if (child.IsA("BasePart")) parts.push(child);
 for (const part of parts) {
  part.Anchored = true;
  part.CanCollide = false;
  part.CanTouch = false;
  part.CanQuery = false;
  part.Massless = true;
 }
}

function acquirePet(record: PetRecord): Instance | undefined {
 const key = followerKey(record);
 const pool = followerPool.get(key);
 let pet = pool?.pop();
 if (!pet) {
  const folder = ReplicatedStorage.FindFirstChild("PetModels");
  const template = folder?.FindFirstChild(record.PetId);
  if (!template || (!template.IsA("Model") && !template.IsA("BasePart"))) return undefined;
  pet = template.Clone();
 }
 preparePet(pet);
 pet.Name = "LocalPet_" + record.PetId;
 pet.FindFirstChild("PetVariantHighlight")?.Destroy();
 const highlight = new Instance("Highlight");
 highlight.Name = "PetVariantHighlight";
 highlight.DepthMode = Enum.HighlightDepthMode.Occluded;
 highlight.FillTransparency = record.Variant === "Normal" && !record.Shiny ? 1 : 0.68;
 highlight.OutlineTransparency = 0.08;
 highlight.FillColor = record.Variant === "Rainbow" ? Color3.fromRGB(185, 110, 255)
  : record.Variant === "Gold" ? Color3.fromRGB(255, 195, 65) : Color3.fromRGB(110, 220, 255);
 highlight.OutlineColor = highlight.FillColor;
 highlight.Parent = pet;
 pet.Parent = Workspace;
 return pet;
}

function releasePet(item: { Key: string; Instance: Instance; RecordId: string }) {
 item.Instance.Parent = undefined;
 const pool = followerPool.get(item.Key) ?? [];
 if (pool.size() < 8) {
  pool.push(item.Instance);
  followerPool.set(item.Key, pool);
 } else {
  item.Instance.Destroy();
 }
}

function syncFollowers() {
 const data = PlayerDataController.getData();
 const pets: PetRecord[] = data ? data.Pets : [];
 const equipped: PetRecord[] = [];
 for (const record of pets) {
  if (record.Equipped && equipped.size() < 3) equipped.push(record);
 }
 for (let i = activeFollowers.size() - 1; i >= 0; i--) {
  const current = activeFollowers[i];
  const stillEquipped = equipped.find(record => record.Id === current.RecordId && followerKey(record) === current.Key);
  if (!stillEquipped) {
   releasePet(current);
   for (let j = i; j < activeFollowers.size() - 1; j++) activeFollowers[j] = activeFollowers[j + 1];
   activeFollowers.pop();
  }
 }
 for (const record of equipped) {
  if (activeFollowers.some(item => item.RecordId === record.Id)) continue;
  const instance = acquirePet(record);
  if (instance) activeFollowers.push({ Key: followerKey(record), Instance: instance, RecordId: record.Id });
 }
}

function updateFollowers(deltaTime: number) {
 const character = Players.LocalPlayer.Character;
 const root = character?.FindFirstChild("HumanoidRootPart") as BasePart | undefined;
 if (!character || !root) return;
 const camera = Workspace.CurrentCamera;
 const distance = camera ? root.Position.sub(camera.CFrame.Position).Magnitude : 0;
 if (distance > 160) {
  for (const item of activeFollowers) {
   if (item.Instance.IsA("Model")) {
    for (const part of item.Instance.GetDescendants()) if (part.IsA("BasePart")) part.LocalTransparencyModifier = 1;
   } else if (item.Instance.IsA("BasePart")) item.Instance.LocalTransparencyModifier = 1;
  }
  return;
 }

 if (distance > 70 && os.clock() - lastFollowerUpdate < 0.2) return;
 lastFollowerUpdate = os.clock();
 const params = new RaycastParams();
 params.FilterType = Enum.RaycastFilterType.Exclude;
 params.FilterDescendantsInstances = [character, ...activeFollowers.map(item => item.Instance)];
 const alpha = math.clamp(deltaTime * (distance > 70 ? 4 : 9), 0, 1);
 for (let i = 0; i < activeFollowers.size(); i++) {
  const instance = activeFollowers[i].Instance;
  const x = (i - (activeFollowers.size() - 1) / 2) * 3.2;
  const z = 4 + math.floor(i / 3) * 2.8;
  const flat = root.Position.add(root.CFrame.RightVector.mul(x)).sub(root.CFrame.LookVector.mul(z));
  const hit = Workspace.Raycast(flat.add(new Vector3(0, 12, 0)), new Vector3(0, -40, 0), params);
  const groundY = hit?.Position.Y ?? root.Position.Y - 3;
  const bob = math.sin(os.clock() * 3 + i * 1.7) * 0.22;
  const position = new Vector3(flat.X, groundY + 1.4 + bob, flat.Z);
  const target = CFrame.lookAt(position, root.Position);
  setPivot(instance, getPivot(instance).Lerp(target, alpha));
  if (instance.IsA("Model")) {
   for (const part of instance.GetDescendants()) if (part.IsA("BasePart")) part.LocalTransparencyModifier = 0;
  } else if (instance.IsA("BasePart")) instance.LocalTransparencyModifier = 0;
 }
}

function refreshAutoButtons() {
 for (const [, billboard] of billboards) {
  const panel = billboard.FindFirstChild("Container");
  const button = panel?.FindFirstChild("AutoHatch");
  if (!button || !button.IsA("TextButton")) continue;
  button.Text = autoHatch() ? "AUTO: ON" : "AUTO: OFF";
  button.BackgroundColor3 = autoHatch() ? Color3.fromRGB(80, 220, 125) : Color3.fromRGB(235, 165, 65);
 }
}

function startAutoHatch() {
 if (autoHatch()) return;
 autoHatch(true);
 refreshAutoButtons();
 const loopId = ++autoLoopId;
 task.spawn(() => {
  while (autoHatch() && loopId === autoLoopId) {
   if (!busy()) PetController.hatch(1);
   task.wait(1.15);
  }
 });
}

function stopAutoHatch() {
 autoHatch(false);
 autoLoopId++;
 refreshAutoButtons();
}

export const PetController: ServiceModule & {
 selectedEgg: typeof selectedEgg;
 busy: typeof busy;
 resultPets: typeof resultPets;
 resultMessage: typeof resultMessage;
 resultVersion: typeof resultVersion;
 autoHatch: typeof autoHatch;
 openEgg(id: string, count: number): void;
 hatch(count: number): void;
 setEquipped(id: string, equipped: boolean): void;
 setPetLocked(id: string, locked: boolean): void;
 deletePets(ids: string[]): void;
 setMessage(message: string): void;
 equipBest(): void;
 unequipAll(): void;
 startAutoHatch(): void;
 stopAutoHatch(): void;
} = {
 Id: "PetController",
 selectedEgg,
 busy,
 resultPets,
 resultMessage,
 resultVersion,
 autoHatch,

 Init() {
  Network.onClient("PetHatchResult", (success, message, pets) => {
   busy(false);
   resultMessage(message);
   resultPets(pets);
   resultVersion(resultVersion() + 1);
   if (success) revealPets(selectedEgg(), pets);
   else if (autoHatch()) stopAutoHatch();
  });

  setupEggBillboards();
  RunService.RenderStepped.Connect(deltaTime => {
   if (os.clock() - lastFollowerSync >= 0.5) {
    lastFollowerSync = os.clock();
    syncFollowers();
   }
   updateFollowers(deltaTime);
  });

  UserInputService.InputBegan.Connect((input, processed) => {
   if (processed || busy()) return;
   const index = input.KeyCode === Enum.KeyCode.E ? 0
    : input.KeyCode === Enum.KeyCode.F ? 1
    : input.KeyCode === Enum.KeyCode.G ? 2 : -1;
   if (index < 0) return;
   for (const [id, billboard] of billboards) {
    if (billboard.Enabled) {
     selectedEgg(id);
     const count = index === 0 ? HATCH_COUNTS[0] : index === 1 ? HATCH_COUNTS[1] : HATCH_COUNTS[2];
     this.hatch(count);
     return;
    }
   }
  });
 },

 openEgg(id: string, count: number) {
  if (busy() || !getEgg(id) || !HATCH_COUNTS.includes(count as (typeof HATCH_COUNTS)[number])) return;
  selectedEgg(id);
  this.hatch(count);
 },

 hatch(count: number) {
  if (busy()) return;
  busy(true);
  resultMessage("Opening...");
  resultPets([]);
  const eggId = selectedEgg();
  const currentRequest = ++requestId;
  Network.fireServer("HatchPets", eggId, count);
  task.delay(5, () => {
   if (!busy() || currentRequest !== requestId) return;
   busy(false);
   resultMessage("Request timed out. Please try again.");
   resultVersion(resultVersion() + 1);
   if (autoHatch()) stopAutoHatch();
  });
 },

 setEquipped(id: string, equipped: boolean) {
  Network.fireServer("SetPetEquipped", id, equipped);
 },

 setPetLocked(id: string, locked: boolean) {
  Network.fireServer("SetPetLocked", id, locked);
 },

 deletePets(ids: string[]) {
  if (ids.size() > 0) Network.fireServer("DeletePets", ids);
 },

 equipBest() {
  Network.fireServer("EquipBestPets");
 },

 unequipAll() {
  Network.fireServer("UnequipAllPets");
 },

 startAutoHatch() {
  startAutoHatch();
 },

 stopAutoHatch() {
  stopAutoHatch();
 },

 setMessage(message: string) {
  resultMessage(message);
  resultVersion(resultVersion() + 1);
 },
};
