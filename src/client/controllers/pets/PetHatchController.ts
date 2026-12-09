import { Players, ReplicatedStorage, RunService, UserInputService, Workspace } from "@rbxts/services";
import { source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { PetRecord } from "shared/data/PlayerData";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import {
 getPet, getEgg, getPetChance, HATCH_COUNTS, VARIANT_CHANCES, SHINY_CHANCE,
 EGG_INTERACTION_DISTANCE, MAX_PET_INVENTORY,
} from "shared/config/Pets";
import { preparePet, setPivot } from "./PetVisuals";

const selectedEgg = source("Forest");
const busy = source(false);
const resultPets = source<PetRecord[]>([]);
const resultMessage = source("");
const resultVersion = source(0);
const autoHatch = source(false);
const PET_RARITY_COLORS = {
 Common: Color3.fromRGB(155, 165, 185),
 Uncommon: Color3.fromRGB(80, 205, 120),
 Rare: Color3.fromRGB(75, 160, 245),
 Epic: Color3.fromRGB(185, 100, 245),
 Legendary: Color3.fromRGB(255, 190, 65),
} as const;
const HATCH_BUTTON_COLORS = [
 [Color3.fromRGB(74, 205, 116), Color3.fromRGB(35, 145, 78)],
 [Color3.fromRGB(70, 165, 245), Color3.fromRGB(42, 105, 205)],
 [Color3.fromRGB(185, 115, 255), Color3.fromRGB(112, 65, 195)],
];
let requestId = 0;
let autoLoopId = 0;
let activeEggId: string | undefined;
let pendingEggId = "Forest";
let eggBillboard: BillboardGui | undefined;
let eggPanel: Frame | undefined;
let billboardScale: UIScale | undefined;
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

function createPetViewport(parent: Instance, petId: string, fallbackEmoji: string): ViewportFrame {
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
 return viewport;
}

function createPetCard(parent: Instance, eggId: string, petIndex: number) {
 const egg = getEgg(eggId);
 const pet = egg?.Pets[petIndex];
 if (!egg || !pet) return;
 const card = new Instance("Frame");
 card.Name = pet.Id + "Card";
 card.Size = UDim2.fromOffset(88, 142);
 card.BackgroundColor3 = Color3.fromRGB(31, 39, 62);
 card.BorderSizePixel = 0;
 card.LayoutOrder = petIndex;
 card.Parent = parent;
 addCorner(card, 11);
 addStroke(card, PET_RARITY_COLORS[pet.Rarity], 2);

 const viewport = createPetViewport(card, pet.Id, pet.Emoji);
 viewport.Size = UDim2.fromOffset(76, 72);
 viewport.Position = new UDim2(0.5, 0, 0, 5);

 const name = new Instance("TextLabel");
 name.Size = new UDim2(1, -6, 0, 20);
 name.Position = new UDim2(0, 3, 0, 80);
 name.BackgroundTransparency = 1;
 name.Text = pet.Name;
 name.TextColor3 = Color3.fromRGB(255, 255, 255);
 name.TextSize = 12;
 name.Font = Enum.Font.GothamBold;
 name.TextTruncate = Enum.TextTruncate.AtEnd;
 name.Parent = card;

 const rarity = new Instance("TextLabel");
 rarity.Size = new UDim2(1, -6, 0, 16);
 rarity.Position = new UDim2(0, 3, 0, 101);
 rarity.BackgroundTransparency = 1;
 rarity.Text = string.upper(pet.Rarity);
 rarity.TextColor3 = PET_RARITY_COLORS[pet.Rarity];
 rarity.TextSize = 10;
 rarity.Font = Enum.Font.GothamBlack;
 rarity.Parent = card;

 const chance = new Instance("TextLabel");
 chance.Size = new UDim2(1, -6, 0, 16);
 chance.Position = new UDim2(0, 3, 0, 120);
 chance.BackgroundTransparency = 1;
 chance.Text = string.format("%.1f", getPetChance(egg, pet.Id)) + "%";
 chance.TextColor3 = Color3.fromRGB(225, 232, 250);
 chance.TextSize = 11;
 chance.Font = Enum.Font.GothamBold;
 chance.Parent = card;
}

function createHatchButton(parent: Instance, count: number, index: number) {
 const button = new Instance("TextButton");
 button.Name = "HatchX" + count;
 button.Size = new UDim2(0, 108, 0, 58);
 button.Position = new UDim2(0, 12 + index * 114, 0, 248);
 button.BackgroundColor3 = HATCH_BUTTON_COLORS[index][0];
 button.BorderSizePixel = 0;
 button.AutoButtonColor = false;
 button.Text = "";
 button.ZIndex = 3;
 button.Parent = parent;
 addCorner(button, 12);
 addStroke(button, Color3.fromRGB(18, 23, 40), 2);
 addGradient(button, HATCH_BUTTON_COLORS[index][0], HATCH_BUTTON_COLORS[index][1]);

 const title = new Instance("TextLabel");
 title.Name = "Count";
 title.Size = new UDim2(1, 0, 0, 27);
 title.Position = UDim2.fromOffset(0, 4);
 title.BackgroundTransparency = 1;
 title.Text = (index === 0 ? "E" : index === 1 ? "F" : "G") + "  •  x" + count;
 title.TextColor3 = Color3.fromRGB(255, 255, 255);
 title.TextSize = 18;
 title.Font = Enum.Font.GothamBlack;
 title.ZIndex = 4;
 title.Parent = button;

 const price = new Instance("TextLabel");
 price.Name = "Price";
 price.Size = new UDim2(1, -8, 0, 19);
 price.Position = UDim2.fromOffset(4, 33);
 price.BackgroundTransparency = 1;
 price.Text = "";
 price.TextColor3 = Color3.fromRGB(245, 245, 255);
 price.TextSize = 11;
 price.Font = Enum.Font.GothamBold;
 price.ZIndex = 4;
 price.Parent = button;

 button.Activated.Connect(() => {
  const id = activeEggId;
  const egg = id ? getEgg(id) : undefined;
  const data = PlayerDataController.getData();
  const freeSlots = MAX_PET_INVENTORY - (data?.Pets?.size() ?? 0);
  const clicks = data?.Clicks ?? 0;
  if (id && egg && !busy() && freeSlots >= count && clicks >= egg.Price * count) {
   selectedEgg(id);
   hatch(count);
  }
 });
 hatchButtons.set(count, button);
}

function createEggBillboard() {
 if (eggBillboard) return;
 const billboard = new Instance("BillboardGui");
 billboard.Name = "PetEggBillboard";
 billboard.Size = UDim2.fromOffset(500, 338);
 billboard.StudsOffsetWorldSpace = new Vector3(0, 5.8, 0);
 billboard.AlwaysOnTop = true;
 billboard.LightInfluence = 0;
 billboard.MaxDistance = 30;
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
 const responsiveScale = new Instance("UIScale");
 responsiveScale.Name = "ResponsiveScale";
 responsiveScale.Scale = 1;
 responsiveScale.Parent = panel;
 billboardScale = responsiveScale;
 addCorner(panel, 18);
 addStroke(panel, Color3.fromRGB(10, 14, 28), 4);
 addGradient(panel, Color3.fromRGB(48, 62, 100), Color3.fromRGB(20, 25, 45));

 const accent = new Instance("Frame");
 accent.Name = "EggAccent";
 accent.Size = new UDim2(1, -16, 0, 5);
 accent.Position = UDim2.fromOffset(8, 7);
 accent.BackgroundColor3 = Color3.fromRGB(90, 190, 120);
 accent.BorderSizePixel = 0;
 accent.Parent = panel;
 addCorner(accent, 4);

 const title = new Instance("TextLabel");
 title.Name = "EggTitle";
 title.Size = new UDim2(0.66, -16, 0, 31);
 title.Position = UDim2.fromOffset(14, 15);
 title.BackgroundTransparency = 1;
 title.Text = "EGG";
 title.TextColor3 = Color3.fromRGB(255, 255, 255);
 title.TextSize = 24;
 title.Font = Enum.Font.GothamBlack;
 title.TextXAlignment = Enum.TextXAlignment.Left;
 title.TextTruncate = Enum.TextTruncate.AtEnd;
 title.Parent = panel;

 const price = new Instance("TextLabel");
 price.Name = "EggPrice";
 price.Size = new UDim2(0.34, -12, 0, 28);
 price.Position = new UDim2(0.66, 0, 0, 17);
 price.BackgroundTransparency = 1;
 price.Text = "";
 price.TextColor3 = Color3.fromRGB(255, 222, 105);
 price.TextSize = 14;
 price.Font = Enum.Font.GothamBold;
 price.TextXAlignment = Enum.TextXAlignment.Right;
 price.Parent = panel;
 priceLabel = price;

 const cards = new Instance("Frame");
 cards.Name = "PetCards";
 cards.Size = new UDim2(1, -24, 0, 146);
 cards.Position = UDim2.fromOffset(12, 56);
 cards.BackgroundTransparency = 1;
 cards.Parent = panel;
 petCards = cards;

 const variantInfo = new Instance("TextLabel");
 variantInfo.Name = "VariantChances";
 variantInfo.Size = new UDim2(1, -24, 0, 18);
 variantInfo.Position = UDim2.fromOffset(12, 207);
 variantInfo.BackgroundTransparency = 1;
 variantInfo.Text = "NORMAL " + VARIANT_CHANCES.Normal + "%  •  GOLD " + VARIANT_CHANCES.Gold + "%  •  RAINBOW " + VARIANT_CHANCES.Rainbow + "%  •  SHINY " + SHINY_CHANCE + "%";
 variantInfo.TextColor3 = Color3.fromRGB(205, 214, 240);
 variantInfo.TextSize = 11;
 variantInfo.Font = Enum.Font.GothamBold;
 variantInfo.Parent = panel;

 for (let i = 0; i < HATCH_COUNTS.size(); i++) createHatchButton(panel, HATCH_COUNTS[i], i);

 const auto = new Instance("TextButton");
 auto.Name = "AutoHatch";
 auto.Size = new UDim2(0, 132, 0, 58);
 auto.Position = new UDim2(0, 356, 0, 248);
 auto.BackgroundColor3 = Color3.fromRGB(224, 163, 63);
 auto.BorderSizePixel = 0;
 auto.AutoButtonColor = false;
 auto.Text = "AUTO OFF";
 auto.TextColor3 = Color3.fromRGB(30, 32, 45);
 auto.TextSize = 16;
 auto.Font = Enum.Font.GothamBlack;
 auto.Parent = panel;
 addCorner(auto, 12);
 addStroke(auto, Color3.fromRGB(70, 48, 15), 2);
 auto.Activated.Connect(() => {
  const id = activeEggId;
  if (!id || busy()) return;
  const egg = getEgg(id);
  const data = PlayerDataController.getData();
  if (!egg || (data?.Pets?.size() ?? 0) >= MAX_PET_INVENTORY || (data?.Clicks ?? 0) < egg.Price) return;
  selectedEgg(id);
  if (autoHatch()) stopAutoHatch();
  else startAutoHatch();
  updateBillboardState();
 });
 autoButton = auto;

 const status = new Instance("TextLabel");
 status.Name = "Status";
 status.Size = new UDim2(1, -24, 0, 18);
 status.Position = UDim2.fromOffset(12, 314);
 status.BackgroundTransparency = 1;
 status.Text = "E / F / G  •  APPROACH AN EGG";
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
 const accent = eggPanel.FindFirstChild("EggAccent") as Frame | undefined;
 if (title) title.Text = string.upper(egg.Name);
 if (accent) accent.BackgroundColor3 = egg.Color;
 if (priceLabel) priceLabel.Text = tostring(egg.Price) + " CLICKS / EGG";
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
 const inventorySize = data?.Pets?.size() ?? 0;
 const freeSlots = math.max(0, MAX_PET_INVENTORY - inventorySize);
 for (let i = 0; i < HATCH_COUNTS.size(); i++) {
  const count = HATCH_COUNTS[i];
  const button = hatchButtons.get(count);
  const label = button?.FindFirstChild("Price") as TextLabel | undefined;
  const total = egg ? egg.Price * count : 0;
  const enoughSpace = freeSlots >= count;
  const affordable = egg !== undefined && clicks >= total && enoughSpace && !busy();
  if (label) {
   label.Text = !enoughSpace ? "NEED " + count + " SLOTS" : total > 0 ? tostring(total) + " CLICKS" : "";
   label.TextColor3 = affordable ? Color3.fromRGB(255, 255, 255) : Color3.fromRGB(255, 180, 180);
  }
  if (button) {
   button.Active = affordable;
   button.BackgroundTransparency = affordable ? 0 : 0.52;
  }
 }
 if (autoButton) {
  const canAuto = egg !== undefined && freeSlots > 0 && clicks >= egg.Price && !busy();
  autoButton.Text = autoHatch() ? "AUTO: ON" : "AUTO: OFF";
  autoButton.BackgroundColor3 = autoHatch() ? Color3.fromRGB(75, 210, 125) : Color3.fromRGB(224, 163, 63);
  autoButton.Active = canAuto || autoHatch();
  autoButton.BackgroundTransparency = autoButton.Active ? 0 : 0.5;
 }
 if (statusLabel) {
  if (busy()) statusLabel.Text = "OPENING...";
  else if (resultMessage() !== "") statusLabel.Text = resultMessage();
  else if (freeSlots <= 0) statusLabel.Text = "PET INVENTORY FULL";
  else if (egg && clicks < egg.Price) statusLabel.Text = "NOT ENOUGH CLICKS";
  else statusLabel.Text = "E / F / G TO OPEN  •  CHOOSE x1 / x3 / x8";
 }
}

function updateEggBillboard() {
 if (!eggBillboard) return;
 const camera = Workspace.CurrentCamera;
 if (camera && billboardScale) {
  const viewport = camera.ViewportSize;
  billboardScale.Scale = math.clamp(math.min(viewport.X / 540, viewport.Y / 390), 0.62, 1);
 }
 const character = Players.LocalPlayer.Character;
 const root = character?.FindFirstChild("HumanoidRootPart") as BasePart | undefined;
 const folder = Workspace.FindFirstChild("PetEggs");
 if (!root || !folder) {
  eggBillboard.Enabled = false;
  eggBillboard.Adornee = undefined;
  activeEggId = undefined;
  if (autoHatch()) stopAutoHatch();
  return;
 }

 let nearestId: string | undefined;
 let nearestPart: BasePart | undefined;
 let nearestDistance = EGG_INTERACTION_DISTANCE;
 // Keep the current egg briefly while inside a small hysteresis margin.
 if (activeEggId) {
  const current = findEggPart(activeEggId);
  if (current) {
   const distance = root.Position.sub(current.Position).Magnitude;
   if (distance <= EGG_INTERACTION_DISTANCE + 2) {
    nearestId = activeEggId;
    nearestPart = current;
    nearestDistance = distance;
   }
  }
 }
 for (const child of folder.GetChildren()) {
  if (!child.IsA("BasePart")) continue;
  const id = string.gsub(child.Name, "Egg$", "")[0];
  if (!getEgg(id)) continue;
  const distance = root.Position.sub(child.Position).Magnitude;
  if (distance <= EGG_INTERACTION_DISTANCE && distance < nearestDistance) {
   nearestDistance = distance;
   nearestId = id;
   nearestPart = child;
  }
 }

 if (!nearestId || !nearestPart) {
  eggBillboard.Enabled = false;
  eggBillboard.Adornee = undefined;
  activeEggId = undefined;
  if (autoHatch()) stopAutoHatch();
  return;
 }

 const changed = activeEggId !== nearestId;
 activeEggId = nearestId;
 if (eggBillboard.Adornee !== nearestPart) eggBillboard.Adornee = nearestPart;
 if (changed) {
  if (autoHatch()) stopAutoHatch();
  selectedEgg(nearestId);
  resultMessage("");
  renderEgg(nearestId);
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
   task.wait(0.2);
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
   : record.Variant === "Gold" ? Color3.fromRGB(255, 205, 75) : PET_RARITY_COLORS[definition.Rarity];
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

function startAutoHatch() {
 if (autoHatch()) return;
 autoHatch(true);
 updateBillboardState();
 const loopId = ++autoLoopId;
 task.spawn(() => {
  while (autoHatch() && loopId === autoLoopId) {
   const egg = getEgg(selectedEgg());
   const data = PlayerDataController.getData();
   const hasSpace = (data?.Pets?.size() ?? 0) < MAX_PET_INVENTORY;
   if (!egg || !hasSpace || (data?.Clicks ?? 0) < egg.Price) {
    stopAutoHatch();
    break;
   }
   if (!busy()) hatch(1);
   task.wait(1.15);
  }
 });
}

function stopAutoHatch() {
 autoHatch(false);
 autoLoopId++;
 updateBillboardState();
}

function hatch(count: number) {
 if (busy() || !HATCH_COUNTS.includes(count as (typeof HATCH_COUNTS)[number])) return;
 const egg = getEgg(selectedEgg());
 const data = PlayerDataController.getData();
 if (!egg || !data) return;
 if ((data.Pets?.size() ?? 0) + count > MAX_PET_INVENTORY) {
  resultMessage("Pet inventory is full.");
  resultVersion(resultVersion() + 1);
  if (autoHatch()) stopAutoHatch();
  updateBillboardState();
  return;
 }
 if (data.Clicks < egg.Price * count) {
  resultMessage("Not enough clicks.");
  resultVersion(resultVersion() + 1);
  if (autoHatch()) stopAutoHatch();
  updateBillboardState();
  return;
 }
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
}
function openEgg(id: string, count: number) {
 if (busy() || !getEgg(id) || !HATCH_COUNTS.includes(count as (typeof HATCH_COUNTS)[number])) return;
 selectedEgg(id);
 hatch(count);
}
function init() {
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
 UserInputService.InputBegan.Connect((input, processed) => {
  if (processed || busy() || !activeEggId) return;
  const index = input.KeyCode === Enum.KeyCode.E ? 0
   : input.KeyCode === Enum.KeyCode.F ? 1
   : input.KeyCode === Enum.KeyCode.G ? 2 : -1;
  if (index < 0) return;
  selectedEgg(activeEggId);
  const count = index === 0 ? HATCH_COUNTS[0] : index === 1 ? HATCH_COUNTS[1] : HATCH_COUNTS[2];
  hatch(count);
 });
}
export const PetHatchController = {
 selectedEgg, busy, resultPets, resultMessage, resultVersion, autoHatch,
 init, openEgg, hatch, startAutoHatch, stopAutoHatch,
 setMessage(message: string) {
  resultMessage(message);
  resultVersion(resultVersion() + 1);
 },
};
