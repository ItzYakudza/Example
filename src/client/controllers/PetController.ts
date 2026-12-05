import { Players, ReplicatedStorage, RunService, UserInputService, Workspace } from "@rbxts/services";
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
const HATCH_BUTTON_COLORS = [
 [Color3.fromRGB(74, 205, 116), Color3.fromRGB(35, 145, 78)],
 [Color3.fromRGB(70, 165, 245), Color3.fromRGB(42, 105, 205)],
 [Color3.fromRGB(185, 115, 255), Color3.fromRGB(112, 65, 195)],
];
const NEAR_DISTANCE = 22;
const followerPool = new Map<string, Instance[]>();
interface ActiveFollower { Key: string; Instance: Instance; RecordId: string; }
interface PlayerFollowerState { Player: Player; Folder: Folder; Followers: ActiveFollower[]; LastUpdate: number; }
const playerFollowers = new Map<number, PlayerFollowerState>();
const visualSnapshots = new Map<number, PetRecord[]>();
let localPetsFolder: Folder | undefined;
let requestId = 0;
let autoLoopId = 0;
let lastFollowerSync = 0;
let activeEggId: string | undefined;
let pendingEggId = "Forest";
let eggBillboard: BillboardGui | undefined;
let eggPanel: Frame | undefined;
let petCards: Frame | undefined;
let priceLabel: TextLabel | undefined;
let statusLabel: TextLabel | undefined;
let autoButton: TextButton | undefined;
const hatchButtons = new Map<number, TextButton>();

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

function createPetViewport(parent: Instance, petId: string, fallbackEmoji: string) {
 const viewport = new Instance("ViewportFrame");
 viewport.Name = petId + "Preview";
 viewport.Size = UDim2.fromOffset(86, 82);
 viewport.Position = new UDim2(0.5, 0, 0, 5);
 viewport.AnchorPoint = new Vector2(0.5, 0);
 viewport.BackgroundColor3 = Color3.fromRGB(28, 34, 57);
 viewport.BorderSizePixel = 0;
 viewport.Ambient = Color3.fromRGB(210, 220, 255);
 viewport.LightColor = Color3.fromRGB(255, 255, 255);
 viewport.LightDirection = new Vector3(-1, -1, -1);
 viewport.Parent = parent;
 addCorner(viewport, 10);

 const world = new Instance("WorldModel");
 world.Parent = viewport;
 const camera = new Instance("Camera");
 camera.Parent = viewport;
 viewport.CurrentCamera = camera;

 const folder = ReplicatedStorage.FindFirstChild("PetModels");
 const template = folder?.FindFirstChild(petId);
 if (template && (template.IsA("Model") || template.IsA("BasePart"))) {
  const clone = template.Clone();
  const parts: BasePart[] = [];
  if (clone.IsA("BasePart")) parts.push(clone);
  for (const descendant of clone.GetDescendants()) if (descendant.IsA("BasePart")) parts.push(descendant);
  for (const part of parts) {
   part.Anchored = true;
   part.CanCollide = false;
   part.CanTouch = false;
   part.CanQuery = false;
  }
  if (clone.IsA("Model")) clone.PivotTo(CFrame.identity);
  else clone.CFrame = CFrame.identity;
  clone.Parent = world;
  const size = clone.IsA("Model") ? clone.GetExtentsSize() : clone.Size;
  const focus = new Vector3(0, size.Y * 0.12, 0);
  const distance = math.max(2.8, size.Magnitude * 1.45);
  camera.CFrame = CFrame.lookAt(focus.add(new Vector3(0, size.Y * 0.08, distance)), focus);
 } else {
  const fallback = new Instance("TextLabel");
  fallback.Size = UDim2.fromScale(1, 1);
  fallback.BackgroundTransparency = 1;
  fallback.Text = fallbackEmoji;
  fallback.TextSize = 46;
  fallback.Font = Enum.Font.GothamBlack;
  fallback.Parent = viewport;
 }
}

function createPetCard(parent: Instance, eggId: string, petIndex: number) {
 const egg = getEgg(eggId);
 const pet = egg?.Pets[petIndex];
 if (!egg || !pet) return;
 const card = new Instance("Frame");
 card.Name = pet.Id + "Card";
 card.Size = UDim2.fromOffset(100, 158);
 card.BackgroundColor3 = Color3.fromRGB(37, 45, 72);
 card.BorderSizePixel = 0;
 card.LayoutOrder = petIndex;
 card.Parent = parent;
 addCorner(card, 12);
 addStroke(card, RARITY_COLORS[pet.Rarity], 2);

 createPetViewport(card, pet.Id, pet.Emoji);

 const name = new Instance("TextLabel");
 name.Size = new UDim2(1, -8, 0, 24);
 name.Position = new UDim2(0, 4, 0, 91);
 name.BackgroundTransparency = 1;
 name.Text = pet.Name;
 name.TextColor3 = Color3.fromRGB(255, 255, 255);
 name.TextSize = 14;
 name.Font = Enum.Font.GothamBold;
 name.TextTruncate = Enum.TextTruncate.AtEnd;
 name.Parent = card;

 const rarity = new Instance("TextLabel");
 rarity.Size = new UDim2(1, -8, 0, 18);
 rarity.Position = new UDim2(0, 4, 0, 115);
 rarity.BackgroundTransparency = 1;
 rarity.Text = string.upper(pet.Rarity);
 rarity.TextColor3 = RARITY_COLORS[pet.Rarity];
 rarity.TextSize = 11;
 rarity.Font = Enum.Font.GothamBlack;
 rarity.Parent = card;

 const chance = new Instance("TextLabel");
 chance.Size = new UDim2(1, -8, 0, 20);
 chance.Position = new UDim2(0, 4, 0, 134);
 chance.BackgroundTransparency = 1;
 chance.Text = string.format("%.1f", getPetChance(egg, pet.Id)) + "% CHANCE";
 chance.TextColor3 = Color3.fromRGB(225, 232, 250);
 chance.TextSize = 11;
 chance.Font = Enum.Font.GothamBold;
 chance.Parent = card;
}

function createHatchButton(parent: Instance, count: number, index: number) {
 const button = new Instance("TextButton");
 button.Name = "HatchX" + count;
 button.Size = new UDim2(0, 126, 0, 62);
 button.Position = new UDim2(0, 14 + index * 132, 0, 286);
 button.BackgroundColor3 = HATCH_BUTTON_COLORS[index][0];
 button.BorderSizePixel = 0;
 button.AutoButtonColor = false;
 button.Text = "";
 button.ZIndex = 3;
 button.Parent = parent;
 addCorner(button, 12);
 addStroke(button, Color3.fromRGB(18, 23, 40), 3);
 addGradient(button, HATCH_BUTTON_COLORS[index][0], HATCH_BUTTON_COLORS[index][1]);

 const title = new Instance("TextLabel");
 title.Name = "Count";
 title.Size = new UDim2(1, 0, 0, 30);
 title.Position = UDim2.fromOffset(0, 4);
 title.BackgroundTransparency = 1;
 title.Text = "OPEN x" + count;
 title.TextColor3 = Color3.fromRGB(255, 255, 255);
 title.TextSize = 20;
 title.Font = Enum.Font.GothamBlack;
 title.ZIndex = 4;
 title.Parent = button;

 const price = new Instance("TextLabel");
 price.Name = "Price";
 price.Size = new UDim2(1, -8, 0, 22);
 price.Position = UDim2.fromOffset(4, 34);
 price.BackgroundTransparency = 1;
 price.Text = "";
 price.TextColor3 = Color3.fromRGB(245, 245, 255);
 price.TextSize = 13;
 price.Font = Enum.Font.GothamBold;
 price.ZIndex = 4;
 price.Parent = button;

 button.Activated.Connect(() => {
  const id = activeEggId;
  const egg = id ? getEgg(id) : undefined;
  const clicks = PlayerDataController.getData()?.Clicks ?? 0;
  if (id && egg && !busy() && clicks >= egg.Price * count) {
   selectedEgg(id);
   PetController.hatch(count);
  }
 });
 hatchButtons.set(count, button);
}

function createEggBillboard() {
 if (eggBillboard) return;
 const billboard = new Instance("BillboardGui");
 billboard.Name = "PetEggBillboard";
 billboard.Size = UDim2.fromOffset(570, 374);
 billboard.StudsOffsetWorldSpace = new Vector3(0, 7, 0);
 billboard.AlwaysOnTop = true;
 billboard.LightInfluence = 0;
 billboard.MaxDistance = 36;
 billboard.Enabled = false;
 billboard.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
 billboard.Parent = Players.LocalPlayer.WaitForChild("PlayerGui");
 eggBillboard = billboard;

 const panel = new Instance("Frame");
 panel.Name = "Container";
 panel.Size = UDim2.fromScale(1, 1);
 panel.BackgroundColor3 = Color3.fromRGB(24, 30, 52);
 panel.BorderSizePixel = 0;
 panel.Parent = billboard;
 eggPanel = panel;
 addCorner(panel, 20);
 addStroke(panel, Color3.fromRGB(10, 14, 28), 4);
 addGradient(panel, Color3.fromRGB(54, 68, 108), Color3.fromRGB(24, 29, 52));

 const accent = new Instance("Frame");
 accent.Size = new UDim2(1, -16, 0, 6);
 accent.Position = UDim2.fromOffset(8, 7);
 accent.BackgroundColor3 = Color3.fromRGB(90, 190, 120);
 accent.BorderSizePixel = 0;
 accent.Parent = panel;
 addCorner(accent, 4);

 const title = new Instance("TextLabel");
 title.Name = "EggTitle";
 title.Size = new UDim2(1, -24, 0, 34);
 title.Position = UDim2.fromOffset(12, 16);
 title.BackgroundTransparency = 1;
 title.Text = "EGG";
 title.TextColor3 = Color3.fromRGB(255, 255, 255);
 title.TextSize = 27;
 title.Font = Enum.Font.GothamBlack;
 title.TextXAlignment = Enum.TextXAlignment.Left;
 title.Parent = panel;

 const price = new Instance("TextLabel");
 price.Name = "EggPrice";
 price.Size = new UDim2(1, -24, 0, 23);
 price.Position = UDim2.fromOffset(12, 51);
 price.BackgroundTransparency = 1;
 price.Text = "";
 price.TextColor3 = Color3.fromRGB(255, 222, 105);
 price.TextSize = 16;
 price.Font = Enum.Font.GothamBold;
 price.TextXAlignment = Enum.TextXAlignment.Left;
 price.Parent = panel;
 priceLabel = price;

 const cards = new Instance("Frame");
 cards.Name = "PetCards";
 cards.Size = new UDim2(1, -24, 0, 164);
 cards.Position = UDim2.fromOffset(12, 80);
 cards.BackgroundTransparency = 1;
 cards.Parent = panel;
 petCards = cards;

 const variantInfo = new Instance("TextLabel");
 variantInfo.Name = "VariantChances";
 variantInfo.Size = new UDim2(1, -24, 0, 22);
 variantInfo.Position = UDim2.fromOffset(12, 250);
 variantInfo.BackgroundTransparency = 1;
 variantInfo.Text = "NORMAL " + VARIANT_CHANCES.Normal + "%   •   GOLD " + VARIANT_CHANCES.Gold + "%   •   RAINBOW " + VARIANT_CHANCES.Rainbow + "%   •   SHINY " + SHINY_CHANCE + "%";
 variantInfo.TextColor3 = Color3.fromRGB(205, 214, 240);
 variantInfo.TextSize = 13;
 variantInfo.Font = Enum.Font.GothamBold;
 variantInfo.Parent = panel;

 for (let i = 0; i < HATCH_COUNTS.size(); i++) createHatchButton(panel, HATCH_COUNTS[i], i);

 const auto = new Instance("TextButton");
 auto.Name = "AutoHatch";
 auto.Size = new UDim2(0, 152, 0, 62);
 auto.Position = new UDim2(0, 414, 0, 286);
 auto.BackgroundColor3 = Color3.fromRGB(224, 163, 63);
 auto.BorderSizePixel = 0;
 auto.AutoButtonColor = false;
 auto.Text = "AUTO: OFF";
 auto.TextColor3 = Color3.fromRGB(30, 32, 45);
 auto.TextSize = 18;
 auto.Font = Enum.Font.GothamBlack;
 auto.Parent = panel;
 addCorner(auto, 12);
 addStroke(auto, Color3.fromRGB(70, 48, 15), 3);
 auto.Activated.Connect(() => {
  const id = activeEggId;
  if (!id) return;
  selectedEgg(id);
  if (autoHatch()) PetController.stopAutoHatch();
  else PetController.startAutoHatch();
  updateBillboardState();
 });
 autoButton = auto;

 const status = new Instance("TextLabel");
 status.Name = "Status";
 status.Size = new UDim2(1, -24, 0, 18);
 status.Position = UDim2.fromOffset(12, 352);
 status.BackgroundTransparency = 1;
 status.Text = "E / F / G  •  WALK CLOSER TO OPEN";
 status.TextColor3 = Color3.fromRGB(190, 200, 225);
 status.TextSize = 11;
 status.Font = Enum.Font.GothamBold;
 status.Parent = panel;
 statusLabel = status;
}

function renderEgg(eggId: string) {
 const egg = getEgg(eggId);
 if (!egg || !eggBillboard || !eggPanel || !petCards) return;
 const title = eggPanel.FindFirstChild("EggTitle") as TextLabel | undefined;
 const accent = eggPanel.FindFirstChildWhichIsA("Frame");
 if (title) title.Text = string.upper(egg.Name);
 if (accent) accent.BackgroundColor3 = egg.Color;
 if (priceLabel) priceLabel.Text = "PRICE  " + egg.Price + " CLICKS / EGG";
 petCards.ClearAllChildren();
 for (let i = 0; i < egg.Pets.size(); i++) createPetCard(petCards, eggId, i);
 const layout = new Instance("UIListLayout");
 layout.FillDirection = Enum.FillDirection.Horizontal;
 layout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
 layout.VerticalAlignment = Enum.VerticalAlignment.Center;
 layout.Padding = new UDim(0, 6);
 layout.Parent = petCards;
 updateBillboardState();
}

function updateBillboardState() {
 const egg = activeEggId ? getEgg(activeEggId) : undefined;
 const data = PlayerDataController.getData();
 const clicks = data?.Clicks ?? 0;
 for (let i = 0; i < HATCH_COUNTS.size(); i++) {
  const count = HATCH_COUNTS[i];
  const button = hatchButtons.get(count);
  const label = button?.FindFirstChild("Price") as TextLabel | undefined;
  const total = egg ? egg.Price * count : 0;
  const affordable = egg !== undefined && clicks >= total && !busy();
  if (label) {
   label.Text = total > 0 ? total + " CLICKS" : "";
   label.TextColor3 = affordable ? Color3.fromRGB(255, 255, 255) : Color3.fromRGB(255, 170, 170);
  }
  if (button) {
   button.Active = affordable;
   button.BackgroundTransparency = affordable ? 0 : 0.48;
  }
 }
 if (autoButton) {
  autoButton.Text = autoHatch() ? "AUTO: ON" : "AUTO: OFF";
  autoButton.BackgroundColor3 = autoHatch() ? Color3.fromRGB(75, 210, 125) : Color3.fromRGB(224, 163, 63);
 }
 if (statusLabel) {
  statusLabel.Text = busy() ? "OPENING..." : resultMessage() !== "" ? resultMessage() : "E / F / G  •  WALK CLOSER TO OPEN";
 }
}

function updateEggBillboard() {
 if (!eggBillboard) return;
 const character = Players.LocalPlayer.Character;
 const root = character?.FindFirstChild("HumanoidRootPart") as BasePart | undefined;
 const folder = Workspace.FindFirstChild("PetEggs");
 let nearestId: string | undefined;
 let nearestPart: BasePart | undefined;
 let nearestDistance = NEAR_DISTANCE;
 if (root && folder) {
  for (const child of folder.GetChildren()) {
   if (!child.IsA("BasePart")) continue;
   const id = string.gsub(child.Name, "Egg$", "")[0];
   if (!getEgg(id)) continue;
   const distance = root.Position.sub(child.Position).Magnitude;
   if (distance <= nearestDistance) {
    nearestDistance = distance;
    nearestId = id;
    nearestPart = child;
   }
  }
 }
 if (!nearestId || !nearestPart) {
  eggBillboard.Enabled = false;
  eggBillboard.Adornee = undefined;
  activeEggId = undefined;
  if (autoHatch()) PetController.stopAutoHatch();
  return;
 }
 if (activeEggId !== nearestId) {
  activeEggId = nearestId;
  selectedEgg(nearestId);
  eggBillboard.Adornee = nearestPart;
  renderEgg(nearestId);
 } else if (eggBillboard.Adornee !== nearestPart) {
  eggBillboard.Adornee = nearestPart;
 }
 eggBillboard.Enabled = true;
 updateBillboardState();
}

function setupEggBillboards() {
 createEggBillboard();
 task.spawn(() => {
  const folder = Workspace.WaitForChild("PetEggs", 30);
  if (!folder || !folder.IsA("Folder")) return;
  while (Players.LocalPlayer.Parent) {
   updateEggBillboard();
   task.wait(0.12);
  }
 });
}

function revealPets(eggId: string, records: PetRecord[]) {
 const camera = Workspace.CurrentCamera;
 const eggTemplate = findEggPart(eggId);
 if (!camera || !eggTemplate || records.size() === 0) return;

 const egg = eggTemplate.Clone();
 egg.Name = "LocalEggOpening";
 egg.Anchored = true;
 egg.CanCollide = false;
 egg.CanTouch = false;
 egg.CanQuery = false;
 egg.Parent = camera;
 const originalSize = eggTemplate.Size;
 egg.Size = originalSize.mul(0.58);
 egg.LocalTransparencyModifier = 0;

 const openingStarted = os.clock();
 while (os.clock() - openingStarted < 0.95 && egg.Parent) {
  const elapsed = os.clock() - openingStarted;
  const progress = math.clamp(elapsed / 0.95, 0, 1);
  const currentCamera = Workspace.CurrentCamera;
  if (!currentCamera) break;
  const shake = math.sin(elapsed * 38) * (1 - progress) * 0.18;
  const rotation = math.sin(elapsed * 31) * (1 - progress) * 0.42;
  egg.Size = originalSize.mul(0.58 + progress * 0.42);
  egg.CFrame = currentCamera.CFrame.mul(new CFrame(shake, -0.15, -8))
   .mul(CFrame.Angles(rotation, elapsed * 1.4, math.sin(elapsed * 27) * (1 - progress) * 0.3));
  RunService.RenderStepped.Wait();
 }
 egg.Destroy();

 const modelsFolder = ReplicatedStorage.FindFirstChild("PetModels");
 const revealed: Instance[] = [];
 for (let i = 0; i < records.size(); i++) {
  const record = records[i];
  const definition = getPet(record.PetId);
  const template = modelsFolder?.FindFirstChild(record.PetId);
  if (!definition || !template || (!template.IsA("Model") && !template.IsA("BasePart"))) continue;

  const pet = template.Clone();
  pet.Name = "Hatched_" + record.PetId;
  preparePet(pet);
  if (pet.IsA("Model")) pet.ScaleTo(0.72);
  else pet.Size = pet.Size.mul(0.72);

  const highlight = new Instance("Highlight");
  highlight.Name = "HatchRevealHighlight";
  highlight.DepthMode = Enum.HighlightDepthMode.AlwaysOnTop;
  highlight.FillTransparency = 0.72;
  highlight.OutlineTransparency = 0;
  highlight.FillColor = record.Variant === "Rainbow" ? Color3.fromRGB(190, 115, 255)
   : record.Variant === "Gold" ? Color3.fromRGB(255, 205, 75) : RARITY_COLORS[definition.Rarity];
  highlight.OutlineColor = highlight.FillColor;
  highlight.Parent = pet;
  pet.Parent = camera;
  revealed.push(pet);
 }

 const revealStarted = os.clock();
 while (os.clock() - revealStarted < 2.25 && revealed.size() > 0) {
  const elapsed = os.clock() - revealStarted;
  const currentCamera = Workspace.CurrentCamera;
  if (!currentCamera) break;
  for (let i = 0; i < revealed.size(); i++) {
   const pet = revealed[i];
   const offsetX = (i - (revealed.size() - 1) / 2) * 2.65;
   const bob = math.sin(elapsed * 4 + i * 1.3) * 0.22;
   const turn = elapsed * 0.85 + i * 0.7;
   const target = currentCamera.CFrame.mul(new CFrame(offsetX, -0.25 + bob, -8))
    .mul(CFrame.Angles(0, turn, 0));
   setPivot(pet, target);
  }
  RunService.RenderStepped.Wait();
 }

 for (const pet of revealed) pet.Destroy();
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

function ensureLocalPetsFolder(): Folder {
 if (localPetsFolder && localPetsFolder.Parent) return localPetsFolder;
 const existing = Workspace.FindFirstChild("LocalPets");
 if (existing && existing.IsA("Folder")) localPetsFolder = existing;
 else {
  const folder = new Instance("Folder");
  folder.Name = "LocalPets";
  folder.Parent = Workspace;
  localPetsFolder = folder;
 }
 return localPetsFolder;
}

function ensurePlayerPetFolder(player: Player): Folder {
 const root = ensureLocalPetsFolder();
 const existing = root.FindFirstChild(player.Name);
 if (existing && existing.IsA("Folder")) return existing;
 const folder = new Instance("Folder");
 folder.Name = player.Name;
 folder.Parent = root;
 return folder;
}

function acquirePet(record: PetRecord, parent: Folder): Instance | undefined {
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
 pet.Name = record.PetId + "_" + record.Id;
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
 pet.Parent = parent;
 return pet;
}

function releasePet(item: ActiveFollower) {
 item.Instance.Parent = undefined;
 const pool = followerPool.get(item.Key) ?? [];
 if (pool.size() < 8) {
  pool.push(item.Instance);
  followerPool.set(item.Key, pool);
 } else {
  item.Instance.Destroy();
 }
}

function syncPlayerFollowers(player: Player, pets: PetRecord[]) {
 const folder = ensurePlayerPetFolder(player);
 let state = playerFollowers.get(player.UserId);
 if (!state) {
  state = { Player: player, Folder: folder, Followers: [], LastUpdate: 0 };
  playerFollowers.set(player.UserId, state);
 } else {
  state.Folder = folder;
 }

 const equipped: PetRecord[] = [];
 for (const record of pets) if (record.Equipped && equipped.size() < 3) equipped.push(record);

 for (let i = state.Followers.size() - 1; i >= 0; i--) {
  const current = state.Followers[i];
  const stillEquipped = equipped.find(record => record.Id === current.RecordId && followerKey(record) === current.Key);
  if (!stillEquipped) {
   releasePet(current);
   for (let j = i; j < state.Followers.size() - 1; j++) state.Followers[j] = state.Followers[j + 1];
   state.Followers.pop();
  }
 }

 for (const record of equipped) {
  if (state.Followers.some(item => item.RecordId === record.Id)) continue;
  const instance = acquirePet(record, folder);
  if (instance) state.Followers.push({ Key: followerKey(record), Instance: instance, RecordId: record.Id });
 }
}

function syncFollowers() {
 for (const player of Players.GetPlayers()) {
  let pets = visualSnapshots.get(player.UserId) ?? [];
  if (player === Players.LocalPlayer) {
   const data = PlayerDataController.getData();
   pets = data?.Pets ?? [];
   visualSnapshots.set(player.UserId, pets);
  }
  syncPlayerFollowers(player, pets);
 }
}

function updateFollowers(deltaTime: number) {
 const camera = Workspace.CurrentCamera;
 if (!camera) return;
 for (const [, state] of playerFollowers) {
  const player = state.Player;
  const character = player.Character;
  const root = character?.FindFirstChild("HumanoidRootPart") as BasePart | undefined;
  if (!character || !root) continue;

  const distance = root.Position.sub(camera.CFrame.Position).Magnitude;
  if (distance > 160) {
   for (const item of state.Followers) {
    if (item.Instance.IsA("Model")) {
     for (const part of item.Instance.GetDescendants()) if (part.IsA("BasePart")) part.LocalTransparencyModifier = 1;
    } else if (item.Instance.IsA("BasePart")) item.Instance.LocalTransparencyModifier = 1;
   }
   continue;
  }
  if (distance > 70 && os.clock() - state.LastUpdate < 0.2) continue;
  state.LastUpdate = os.clock();

  const params = new RaycastParams();
  params.FilterType = Enum.RaycastFilterType.Exclude;
  const exclusions: Instance[] = [character];
  for (const item of state.Followers) exclusions.push(item.Instance);
  params.FilterDescendantsInstances = exclusions;
  const alpha = math.clamp(deltaTime * (distance > 70 ? 4 : 9), 0, 1);

  for (let i = 0; i < state.Followers.size(); i++) {
   const instance = state.Followers[i].Instance;
   const x = (i - (state.Followers.size() - 1) / 2) * 3.2;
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
}

function startAutoHatch() {
 if (autoHatch()) return;
 autoHatch(true);
 updateBillboardState();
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
 updateBillboardState();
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
   if (success) revealPets(pendingEggId, pets);
   else if (autoHatch()) stopAutoHatch();
   updateBillboardState();
  });

  setupEggBillboards();
  ensureLocalPetsFolder();
  Network.onClient("PetVisualsUpdate", (userId, username, pets) => {
   visualSnapshots.set(userId, pets);
   const player = Players.GetPlayerByUserId(userId);
   if (!player) return;
   if (player.Name !== username) return;
   syncPlayerFollowers(player, pets);
  });
  const initialSnapshots = Network.invokeServer("RequestPetVisuals");
  for (const snapshot of initialSnapshots) {
   visualSnapshots.set(snapshot.UserId, snapshot.Pets);
   const player = Players.GetPlayerByUserId(snapshot.UserId);
   if (player) syncPlayerFollowers(player, snapshot.Pets);
  }
  Players.PlayerRemoving.Connect(player => {
   const state = playerFollowers.get(player.UserId);
   if (state) {
    for (const item of state.Followers) item.Instance.Destroy();
    state.Folder.Destroy();
    playerFollowers.delete(player.UserId);
   }
   visualSnapshots.delete(player.UserId);
  });
  Players.PlayerAdded.Connect(player => {
   task.delay(0.5, () => {
    const pets = visualSnapshots.get(player.UserId) ?? [];
    syncPlayerFollowers(player, pets);
   });
  });
  PlayerDataController.onChanged.connect((data, action) => {
   if (action.Type !== "Init" && !(action.Type === "Set" && action.Path[0] === "Pets")) return;
   visualSnapshots.set(Players.LocalPlayer.UserId, data.Pets ?? []);
   syncPlayerFollowers(Players.LocalPlayer, data.Pets ?? []);
  });
  RunService.RenderStepped.Connect(deltaTime => {
   if (os.clock() - lastFollowerSync >= 0.5) {
    lastFollowerSync = os.clock();
    syncFollowers();
   }
   updateFollowers(deltaTime);
  });

  UserInputService.InputBegan.Connect((input, processed) => {
   if (processed || busy() || !activeEggId) return;
   const index = input.KeyCode === Enum.KeyCode.E ? 0
    : input.KeyCode === Enum.KeyCode.F ? 1
    : input.KeyCode === Enum.KeyCode.G ? 2 : -1;
   if (index < 0) return;
   selectedEgg(activeEggId);
   const count = index === 0 ? HATCH_COUNTS[0] : index === 1 ? HATCH_COUNTS[1] : HATCH_COUNTS[2];
   this.hatch(count);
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
  pendingEggId = eggId;
  const currentRequest = ++requestId;
  Network.fireServer("HatchPets", eggId, count);
  updateBillboardState();
  task.delay(5, () => {
   if (!busy() || currentRequest !== requestId) return;
   busy(false);
   resultMessage("Request timed out. Please try again.");
   resultVersion(resultVersion() + 1);
   if (autoHatch()) stopAutoHatch();
   updateBillboardState();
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
