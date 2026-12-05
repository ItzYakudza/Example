import { Debris, Players, ReplicatedStorage, RunService, TweenService, UserInputService, Workspace } from "@rbxts/services";
import { source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PetRecord } from "shared/data/PlayerData";\nimport { PlayerDataController } from "client/controllers/PlayerDataController";
import { getPet, getEgg, getPetMultiplier, PetRarity, HATCH_COUNTS } from "shared/config/Pets";

const selectedEgg = source("Forest");
const busy = source(false);
const resultPets = source<PetRecord[]>([]);
const resultMessage = source("");
const resultVersion = source(0);\nconst autoHatch = source(false);
const RARITY_COLORS: Record<PetRarity, Color3> = {
 Common: Color3.fromRGB(155, 165, 185), Uncommon: Color3.fromRGB(80, 205, 120),
 Rare: Color3.fromRGB(75, 160, 245), Epic: Color3.fromRGB(185, 100, 245),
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
let requestId = 0;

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
 button.Position = new UDim2(0, 12 + index * 120, 0, 91);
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
  TweenService.Create(button, new TweenInfo(0.12), { Size: new UDim2(0, 116, 0, 73), Position: new UDim2(0, 10 + index * 120, 0, 89) }).Play();
 });
 button.MouseLeave.Connect(() => {
  TweenService.Create(button, new TweenInfo(0.12), { Size: new UDim2(0, 112, 0, 70), Position: new UDim2(0, 12 + index * 120, 0, 91) }).Play();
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
 billboard.Size = new UDim2(0, 384, 0, 174);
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
 subtitle.Size = new UDim2(1, -24, 0, 22);
 subtitle.Position = new UDim2(0, 12, 0, 49);
 subtitle.BackgroundTransparency = 1;
 subtitle.Text = "CHOOSE HOW MANY TO HATCH";
 subtitle.TextColor3 = Color3.fromRGB(225, 233, 255);
 subtitle.TextSize = 14;
 subtitle.Font = Enum.Font.GothamBold;
 subtitle.Parent = panel;

 for (let i = 0; i < HATCH_COUNTS.size(); i++) {
  const count = HATCH_COUNTS[i];
  makeEggButton(panel, eggId, count, i, egg.Price * count);
 }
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
  for (const child of folder.GetChildren()) {
   if (child.IsA("BasePart")) createEggBillboard(child);
  }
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
  orb.Color = RARITY_COLORS[def.Rarity];
  orb.Position = origin.add(new Vector3((i - (records.size() - 1) / 2) * 2.4, 1.5, 0));
  orb.Parent = Workspace;

  const billboard = new Instance("BillboardGui");
  billboard.Size = new UDim2(0, 180, 0, 72);
  billboard.StudsOffset = new Vector3(0, 1.8, 0);
  billboard.AlwaysOnTop = true;
  billboard.Parent = orb;
  const text = new Instance("TextLabel");
  text.Size = UDim2.fromScale(1, 1);
  text.BackgroundTransparency = 1;
  text.Text = def.Emoji + "\n" + def.Name + "  x" + def.Multiplier;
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

export const PetController: ServiceModule & {
 selectedEgg: typeof selectedEgg; busy: typeof busy; resultPets: typeof resultPets;
 resultMessage: typeof resultMessage; resultVersion: typeof resultVersion;
 openEgg(id: string, count: number): void; hatch(count: number): void;
 setEquipped(id: string, equipped: boolean): void; setMessage(message: string): void;
 equipBest(): void; unequipAll(): void; setPetLocked(id: string, locked: boolean): void; deletePets(ids: string[]): void;\n startAutoHatch(): void; stopAutoHatch(): void;
} = {
 Id: "PetController",
 selectedEgg, busy, resultPets, resultMessage, resultVersion, autoHatch,
 Init() {
  Network.onClient("PetHatchResult", (success, message, pets) => {
   busy(false);
   resultMessage(message);
   resultPets(pets);
   resultVersion(resultVersion() + 1);
   if (success) revealPets(selectedEgg(), pets);
  });
  setupEggBillboards();
  UserInputService.InputBegan.Connect((input, processed) => {
   if (processed || busy()) return;
   const index = input.KeyCode === Enum.KeyCode.E ? 0
    : input.KeyCode === Enum.KeyCode.F ? 1
    : input.KeyCode === Enum.KeyCode.G ? 2 : -1;
   if (index < 0) return;
   for (const [id, billboard] of billboards) {
    if (billboard.Enabled) {
     selectedEgg(id);
     this.hatch(HATCH_COUNTS[index]);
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
  });
 },
 setEquipped(id: string, equipped: boolean) {
  Network.fireServer("SetPetEquipped", id, equipped);
 },
 equipBest() {
  Network.fireServer("EquipBestPets");
 },
 unequipAll() {
  Network.fireServer("UnequipAllPets");
 },
 startAutoHatch() { startAutoHatch(); },\n stopAutoHatch() { stopAutoHatch(); },\n setMessage(message: string) {
  resultMessage(message);
  resultVersion(resultVersion() + 1);
 },
};
