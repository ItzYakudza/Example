import { Players, ReplicatedStorage, RunService, UserInputService, Workspace } from "@rbxts/services";
import { cleanup, create, mount, source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { PetRecord } from "shared/data/PlayerData";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { SimButton } from "client/ui/components/SimButton";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
import { Theme } from "client/ui/theme/Theme";
import {
 EGGS, getPet, getEgg, getPetChance, HATCH_COUNTS, VARIANT_CHANCES, SHINY_CHANCE,
 EGG_INTERACTION_DISTANCE, MAX_PET_INVENTORY, EggDefinition, PetDefinition,
} from "shared/config/Pets";
import { preparePet, setPivot } from "./PetVisuals";

const selectedEgg = source("Forest");
const activeEggId = source<string | undefined>(undefined);
const activeEggPart = source<BasePart | undefined>(undefined);
const busy = source(false);
const resultPets = source<PetRecord[]>([]);
const resultMessage = source("");
const resultVersion = source(0);
const autoHatch = source(false);
const playerDataVersion = source(0);

const PET_RARITY_COLORS = {
 Common: Color3.fromRGB(155, 165, 185),
 Uncommon: Color3.fromRGB(80, 205, 120),
 Rare: Color3.fromRGB(75, 160, 245),
 Epic: Color3.fromRGB(185, 100, 245),
 Legendary: Color3.fromRGB(255, 190, 65),
} as const;

let requestId = 0;
let autoLoopId = 0;
let pendingEggId = "Forest";
let unmountBillboard: (() => void) | undefined;

function findEggPart(id: string): BasePart | undefined {
 const folder = Workspace.FindFirstChild("PetEggs");
 const part = folder?.FindFirstChild(id + "Egg");
 return part?.IsA("BasePart") ? part : undefined;
}

function addPetModel(viewport: ViewportFrame, petId: string): Camera {
 const camera = new Instance("Camera");
 const world = new Instance("WorldModel");
 const folder = ReplicatedStorage.FindFirstChild("PetModels");
 const template = folder?.FindFirstChild(petId);

 if (template && (template.IsA("Model") || template.IsA("BasePart"))) {
  const clone = template.Clone();
  const parts: BasePart[] = [];
  if (clone.IsA("BasePart")) parts.push(clone);
  for (const descendant of clone.GetDescendants()) {
   if (descendant.IsA("BasePart")) parts.push(descendant);
  }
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
 }
 world.Parent = viewport;
 camera.Parent = viewport;
 viewport.CurrentCamera = camera;
 return camera;
}

function PetCard(egg: EggDefinition, pet: PetDefinition, index: number) {
 const viewport = create("ViewportFrame")({
  Name: pet.Id + "Preview",
  Size: UDim2.fromOffset(84, 88),
  Position: new UDim2(0.5, 0, 0, 5),
  AnchorPoint: new Vector2(0.5, 0),
  BackgroundColor3: Theme.colors.windowBottom,
  BorderSizePixel: 0,
  Ambient: Color3.fromRGB(210, 220, 255),
  LightColor: Color3.fromRGB(255, 255, 255),
  LightDirection: new Vector3(-1, -1, -1),
  [0]: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
 });
 // Viewport contents are 3D pet assets; the surrounding UI and its lifecycle are owned by Vide.
 const camera = new Instance("Camera");
 const world = new Instance("WorldModel");
 const folder = ReplicatedStorage.FindFirstChild("PetModels");
 const template = folder?.FindFirstChild(pet.Id);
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
  create("TextLabel")({
   Size: UDim2.fromScale(1, 1),
   BackgroundTransparency: 1,
   Text: pet.Emoji,
   TextSize: 46,
   FontFace: Theme.fonts.display,
   Parent: undefined,
  });
 }
 // Keep the 3D world model attached to the Vide-owned viewport.
 world.Parent = viewport;
 camera.Parent = viewport;
 viewport.CurrentCamera = camera;

 return create("Frame")({
  Name: pet.Id + "Card",
  Size: UDim2.fromOffset(96, 166),
  BackgroundColor3: Color3.fromRGB(255, 255, 255),
  BorderSizePixel: 0,
  LayoutOrder: index,
  [0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerPanel) }),
  [1]: create("UIStroke")({
   Color: Theme.colors.outline,
   Thickness: Theme.sizes.stroke,
   ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
  }),
  [2]: create("UIGradient")({ Color: Theme.gradients.gloss, Rotation: 90 }),
  [3]: viewport,
  [4]: create("TextLabel")({
   Size: new UDim2(1, -6, 0, 20),
   Position: new UDim2(0, 3, 0, 96),
   BackgroundTransparency: 1,
   Text: pet.Name,
   TextColor3: Color3.fromRGB(255, 255, 255),
   TextSize: Theme.sizes.text,
   FontFace: Theme.fonts.bold,
   TextTruncate: Enum.TextTruncate.AtEnd,
   [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
  }),
  [5]: create("TextLabel")({
   Size: new UDim2(1, -6, 0, 16),
   Position: new UDim2(0, 3, 0, 119),
   BackgroundTransparency: 1,
   Text: string.upper(pet.Rarity),
   TextColor3: PET_RARITY_COLORS[pet.Rarity],
   TextSize: 13,
   FontFace: Theme.fonts.display,
   [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
  }),
  [6]: create("TextLabel")({
   Size: new UDim2(1, -6, 0, 16),
   Position: new UDim2(0, 3, 0, 140),
   BackgroundTransparency: 1,
   Text: string.format("%.1f", getPetChance(egg, pet.Id)) + "%",
   TextColor3: Color3.fromRGB(225, 232, 250),
   TextSize: 13,
   FontFace: Theme.fonts.bold,
  }),
 });
}

function PetCards(egg: EggDefinition) {
 const children: Record<number, Instance> = {
  [0]: create("UIListLayout")({
   FillDirection: Enum.FillDirection.Horizontal,
   HorizontalAlignment: Enum.HorizontalAlignment.Center,
   VerticalAlignment: Enum.VerticalAlignment.Center,
   Padding: new UDim(0, 6),
   SortOrder: Enum.SortOrder.LayoutOrder,
  }),
 };
 for (let i = 0; i < egg.Pets.size(); i++) children[i + 1] = PetCard(egg, egg.Pets[i], i);
 return create("Frame")({
  Name: egg.Id + "PetCards",
  Size: new UDim2(1, -28, 0, 174),
  Position: UDim2.fromOffset(14, 96),
  BackgroundTransparency: 1,
  Visible: () => activeEggId() === egg.Id,
  ...children,
 });
}

function canHatch(count: number): boolean {
 playerDataVersion();
 const id = activeEggId();
 const egg = id ? getEgg(id) : undefined;
 const data = PlayerDataController.getData();
 return egg !== undefined && !busy() &&
  MAX_PET_INVENTORY - (data?.Pets?.size() ?? 0) >= count &&
  (data?.Clicks ?? 0) >= egg.Price * count;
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
  return;
 }
 if (data.Clicks < egg.Price * count) {
  resultMessage("Not enough clicks.");
  resultVersion(resultVersion() + 1);
  if (autoHatch()) stopAutoHatch();
  return;
 }

 busy(true);
 resultMessage("Opening...");
 resultPets([]);
 pendingEggId = selectedEgg();
 const currentRequest = ++requestId;
 Network.fireServer("HatchPets", pendingEggId, count);
 task.delay(5, () => {
  if (!busy() || currentRequest !== requestId) return;
  busy(false);
  resultMessage("Request timed out. Please try again.");
  resultVersion(resultVersion() + 1);
  if (autoHatch()) stopAutoHatch();
 });
}

function startAutoHatch() {
 if (autoHatch()) return;
 autoHatch(true);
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
}

function hatchButton(count: number, index: number) {
 const key = index === 0 ? "E" : index === 1 ? "F" : "G";
 return SimButton({
  name: "HatchX" + count,
  text: () => {
   playerDataVersion();
   const id = activeEggId();
   const egg = id ? getEgg(id) : undefined;
   const data = PlayerDataController.getData();
   const slots = MAX_PET_INVENTORY - (data?.Pets?.size() ?? 0);
   const price = egg ? egg.Price * count : 0;
   const detail = slots < count ? "NEED " + count + " SLOTS" : tostring(price) + " CLICKS";
   return key + "  •  x" + count + "\n" + detail;
  },
  size: UDim2.fromOffset(116, 64),
  gradient: index === 0 ? Theme.gradients.green : index === 1 ? Theme.gradients.blue : Theme.gradients.red,
  textSize: 20,
  disabled: () => !canHatch(count),
  onClick: () => hatch(count),
 });
}

function AutoHatchSwitch() {
 const animation = useButtonAnimation();
 const enabled = () => autoHatch();
 return create("Frame")({
  Name: "AutoHatchSwitch",
  Size: UDim2.fromOffset(104, 64),
  BackgroundTransparency: 1,
  [0]: create("UIScale")({ Scale: animation.scale }),
  [1]: create("TextButton")({
   Name: "Button",
   Size: UDim2.fromScale(1, 1),
   BackgroundColor3: Color3.fromRGB(255, 255, 255),
   BorderSizePixel: 0,
   AutoButtonColor: false,
   Text: "",
   Active: true,
   Selectable: true,
   Activated: () => {
    if (enabled()) stopAutoHatch();
    else {
     const id = activeEggId();
     const egg = id ? getEgg(id) : undefined;
     const data = PlayerDataController.getData();
     if (egg && !busy() && (data?.Pets?.size() ?? 0) < MAX_PET_INVENTORY && (data?.Clicks ?? 0) >= egg.Price) {
      selectedEgg(id!);
      startAutoHatch();
     } else {
      resultMessage("Need clicks and a free pet slot.");
      resultVersion(resultVersion() + 1);
     }
    }
   },
   MouseEnter: animation.hover,
   MouseLeave: animation.idle,
   MouseButton1Down: animation.press,
   MouseButton1Up: animation.hover,
   [0]: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
   [1]: create("UIStroke")({
    Color: Theme.colors.outline,
    Thickness: 3,
    ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
   }),
   [2]: create("UIGradient")({
    Color: () => enabled() ? Theme.gradients.green : Theme.gradients.red,
    Rotation: 90,
   }),
   [3]: create("TextLabel")({
    Name: "State",
    Size: UDim2.fromScale(1, 1),
    BackgroundTransparency: 1,
    Text: () => enabled() ? "ON" : "OFF",
    TextSize: 27,
    FontFace: Theme.fonts.display,
    TextColor3: Color3.fromRGB(255, 255, 255),
    ZIndex: 2,
    [0]: create("UIStroke")({
     Color: Theme.colors.textOutline,
     Thickness: 3,
     LineJoinMode: Enum.LineJoinMode.Bevel,
    }),
   }),
  }),
 });
}

function EggBillboard() {
 const children: Record<number, Instance> = {
  [0]: create("Frame")({
   Name: "Panel",
   Size: UDim2.fromScale(1, 1),
   BackgroundColor3: Color3.fromRGB(255, 255, 255),
   BorderSizePixel: 0,
   Active: false,
   [0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerWindow) }),
   [1]: create("UIStroke")({
    Color: Theme.colors.outline,
    Thickness: Theme.sizes.strokeStrong,
    ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
   }),
   [2]: create("UIGradient")({
    Color: new ColorSequence(Theme.colors.windowTop, Theme.colors.windowBottom),
    Rotation: 90,
   }),
   [3]: create("TextLabel")({
    Name: "EggTitle",
    Size: new UDim2(1, -30, 0, 54),
    Position: UDim2.fromOffset(15, 5),
    BackgroundTransparency: 1,
    Text: () => {
     const egg = activeEggId() ? getEgg(activeEggId()!) : undefined;
     return egg ? string.upper(egg.Name) : "EGG";
    },
    TextColor3: Color3.fromRGB(255, 255, 255),
    TextSize: Theme.sizes.windowTitleText,
    FontFace: Theme.fonts.display,
    TextXAlignment: Enum.TextXAlignment.Center,
    TextTruncate: Enum.TextTruncate.AtEnd,
    ZIndex: 3,
    [0]: create("UIStroke")({
     Color: Theme.colors.textOutline,
     Thickness: Theme.sizes.textStrokeStrong,
     LineJoinMode: Enum.LineJoinMode.Bevel,
    }),
   }),
   [4]: create("TextLabel")({
    Name: "EggPrice",
    Size: new UDim2(1, -30, 0, 26),
    Position: UDim2.fromOffset(15, 58),
    BackgroundTransparency: 1,
    Text: () => {
     const egg = activeEggId() ? getEgg(activeEggId()!) : undefined;
     return egg ? tostring(egg.Price) + " CLICKS / EGG" : "";
    },
    TextColor3: Color3.fromRGB(255, 225, 125),
    TextSize: 22,
    FontFace: Theme.fonts.bold,
    ZIndex: 3,
    [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 3 }),
   }),
   [5]: create("Frame")({
    Name: "Cards",
    Size: new UDim2(1, -28, 0, 174),
    Position: UDim2.fromOffset(14, 96),
    BackgroundTransparency: 1,
    [0]: create("UIListLayout")({
     FillDirection: Enum.FillDirection.Horizontal,
     HorizontalAlignment: Enum.HorizontalAlignment.Center,
     VerticalAlignment: Enum.VerticalAlignment.Center,
     Padding: new UDim(0, 6),
     SortOrder: Enum.SortOrder.LayoutOrder,
    }),
    ...(() => {
     const cards: Record<number, Instance> = {};
     let index = 0;
     for (const egg of EGGS) {
      for (let i = 0; i < egg.Pets.size(); i++) {
       const pet = egg.Pets[i];
       cards[index++] = create("Frame")({
        Name: egg.Id + "_" + pet.Id,
        Size: UDim2.fromOffset(96, 166),
        BackgroundColor3: Color3.fromRGB(255, 255, 255),
        BorderSizePixel: 0,
        LayoutOrder: i,
        Visible: () => activeEggId() === egg.Id,
        [0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerPanel) }),
        [1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.stroke }),
        [2]: create("UIGradient")({ Color: Theme.gradients.gloss, Rotation: 90 }),
        [3]: create("ViewportFrame")({
         Name: pet.Id + "Preview",
         Size: UDim2.fromOffset(84, 88),
         Position: new UDim2(0.5, 0, 0, 5),
         AnchorPoint: new Vector2(0.5, 0),
         BackgroundColor3: Theme.colors.windowBottom,
         BorderSizePixel: 0,
         Ambient: Color3.fromRGB(210, 220, 255),
         LightColor: Color3.fromRGB(255, 255, 255),
         LightDirection: new Vector3(-1, -1, -1),
         [0]: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
        }),
        [4]: create("TextLabel")({
         Size: new UDim2(1, -6, 0, 20),
         Position: new UDim2(0, 3, 0, 96),
         BackgroundTransparency: 1,
         Text: pet.Name,
         TextColor3: Color3.fromRGB(255, 255, 255),
         TextSize: Theme.sizes.text,
         FontFace: Theme.fonts.bold,
         TextTruncate: Enum.TextTruncate.AtEnd,
         [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
        }),
        [5]: create("TextLabel")({
         Size: new UDim2(1, -6, 0, 16),
         Position: new UDim2(0, 3, 0, 119),
         BackgroundTransparency: 1,
         Text: string.upper(pet.Rarity),
         TextColor3: PET_RARITY_COLORS[pet.Rarity],
         TextSize: 13,
         FontFace: Theme.fonts.display,
         [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
        }),
        [6]: create("TextLabel")({
         Size: new UDim2(1, -6, 0, 16),
         Position: new UDim2(0, 3, 0, 140),
         BackgroundTransparency: 1,
         Text: string.format("%.1f", getPetChance(egg, pet.Id)) + "%",
         TextColor3: Color3.fromRGB(225, 232, 250),
         TextSize: 13,
         FontFace: Theme.fonts.bold,
        }),
       });
      }
     }
     return cards;
    })(),
   }),
   [6]: create("TextLabel")({
    Name: "VariantChances",
    Size: new UDim2(1, -28, 0, 22),
    Position: UDim2.fromOffset(14, 272),
    BackgroundTransparency: 1,
    Text: "NORMAL " + VARIANT_CHANCES.Normal + "%  •  GOLD " + VARIANT_CHANCES.Gold + "%  •  RAINBOW " + VARIANT_CHANCES.Rainbow + "%  •  SHINY " + SHINY_CHANCE + "%",
    TextColor3: Color3.fromRGB(220, 225, 250),
    TextSize: 14,
    FontFace: Theme.fonts.bold,
    ZIndex: 3,
    [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
   }),
   [7]: create("Frame")({
    Name: "Controls",
    Size: new UDim2(1, -28, 0, 66),
    Position: UDim2.fromOffset(14, 300),
    BackgroundTransparency: 1,
    [0]: create("UIListLayout")({
     FillDirection: Enum.FillDirection.Horizontal,
     HorizontalAlignment: Enum.HorizontalAlignment.Center,
     VerticalAlignment: Enum.VerticalAlignment.Center,
     Padding: new UDim(0, 8),
     SortOrder: Enum.SortOrder.LayoutOrder,
    }),
    [1]: hatchButton(1, 0),
    [2]: hatchButton(3, 1),
    [3]: hatchButton(8, 2),
    [4]: AutoHatchSwitch(),
   }),
   [8]: create("TextLabel")({
    Name: "Status",
    Size: new UDim2(1, -28, 0, 20),
    Position: UDim2.fromOffset(14, 370),
    BackgroundTransparency: 1,
    Text: () => {
     playerDataVersion();
     if (busy()) return "OPENING...";
     if (resultMessage() !== "") return resultMessage();
     const data = PlayerDataController.getData();
     if ((data?.Pets?.size() ?? 0) >= MAX_PET_INVENTORY) return "PET INVENTORY FULL";
     const egg = activeEggId() ? getEgg(activeEggId()!) : undefined;
     if (egg && (data?.Clicks ?? 0) < egg.Price) return "NOT ENOUGH CLICKS";
     return "E / F / G  •  CHOOSE HATCH AMOUNT";
    },
    TextColor3: Color3.fromRGB(205, 215, 245),
    TextSize: 14,
    FontFace: Theme.fonts.bold,
    ZIndex: 3,
   }),
  }),
 };
 return create("BillboardGui")({
  Name: "PetEggBillboard",
  Size: UDim2.fromOffset(560, 394),
  StudsOffsetWorldSpace: new Vector3(0, 6, 0),
  AlwaysOnTop: true,
  LightInfluence: 0,
  MaxDistance: EGG_INTERACTION_DISTANCE + 8,
  Enabled: () => activeEggPart() !== undefined,
  Adornee: () => activeEggPart(),
  ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
  ...children,
 });
}

function updateEggBillboard() {
 const character = Players.LocalPlayer.Character;
 const root = character?.FindFirstChild("HumanoidRootPart") as BasePart | undefined;
 const folder = Workspace.FindFirstChild("PetEggs");
 if (!root || !folder) {
  activeEggPart(undefined);
  activeEggId(undefined);
  if (autoHatch()) stopAutoHatch();
  return;
 }

 let nearestId: string | undefined;
 let nearestPart: BasePart | undefined;
 let nearestDistance = EGG_INTERACTION_DISTANCE;

 const currentId = activeEggId();
 if (currentId) {
  const current = findEggPart(currentId);
  if (current) {
   const distance = root.Position.sub(current.Position).Magnitude;
   if (distance <= EGG_INTERACTION_DISTANCE + 2) {
    nearestId = currentId;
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
  activeEggPart(undefined);
  activeEggId(undefined);
  if (autoHatch()) stopAutoHatch();
  return;
 }

 if (currentId !== nearestId) {
  if (autoHatch()) stopAutoHatch();
  selectedEgg(nearestId);
  resultMessage("");
 }
 activeEggId(nearestId);
 activeEggPart(nearestPart);
}

function setupEggBillboards() {
 if (unmountBillboard) return;
 const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
 unmountBillboard = mount(EggBillboard, playerGui);
 task.spawn(() => {
  const folder = Workspace.WaitForChild("PetEggs", 30);
  if (!folder || !folder.IsA("Folder")) return;
  while (Players.LocalPlayer.Parent) {
   updateEggBillboard();
   playerDataVersion(playerDataVersion() + 1);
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
 });

 setupEggBillboards();
 UserInputService.InputBegan.Connect((input, processed) => {
  if (processed || busy() || !activeEggId()) return;
  const index = input.KeyCode === Enum.KeyCode.E ? 0
   : input.KeyCode === Enum.KeyCode.F ? 1
   : input.KeyCode === Enum.KeyCode.G ? 2 : -1;
  if (index < 0) return;
  selectedEgg(activeEggId()!);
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
