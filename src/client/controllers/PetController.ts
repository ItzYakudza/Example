import { Debris, Players, TweenService, Workspace } from "@rbxts/services";
import { source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PetRecord } from "shared/data/PlayerData";
import { getPet, getEgg, PetRarity } from "shared/config/Pets";

const selectedEgg = source("Forest");
const busy = source(false);
const resultPets = source<PetRecord[]>([]);
const resultMessage = source("");
const resultVersion = source(0);
const RARITY_COLORS: Record<PetRarity, Color3> = {
 Common: Color3.fromRGB(155, 165, 185), Uncommon: Color3.fromRGB(80, 205, 120),
 Rare: Color3.fromRGB(75, 160, 245), Epic: Color3.fromRGB(185, 100, 245),
 Legendary: Color3.fromRGB(255, 190, 65),
};
let requestId = 0;

function findEggPart(id: string): BasePart | undefined {
 const folder = Workspace.FindFirstChild("PetEggs");
 const part = folder?.FindFirstChild(id + "Egg");
 return part?.IsA("BasePart") ? part : undefined;
}

function shakeEgg(id: string) {
 const egg = findEggPart(id);
 if (!egg) return;
 const original = egg.CFrame;
 task.spawn(() => {
  for (let i = 0; i < 6; i++) {
   if (!egg.Parent) return;
   const angle = math.rad(i % 2 === 0 ? 17 : -17);
   const tween = TweenService.Create(egg, new TweenInfo(0.12, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
    CFrame: original.ToWorldSpace(CFrame.Angles(0, 0, angle)),
   });
   tween.Play();
   tween.Completed.Wait();
  }
  if (egg.Parent) {
   const finish = TweenService.Create(egg, new TweenInfo(0.18, Enum.EasingStyle.Elastic), { CFrame: original });
   finish.Play();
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
 setEquipped(id: string, equipped: boolean): void; setMessage(message: string): void;\n equipBest(): void; unequipAll(): void;
} = {
 Id: "PetController",
 selectedEgg, busy, resultPets, resultMessage, resultVersion,
 Init() {
  Network.onClient("PetEggOpened", (id, count) => this.openEgg(id, count));
  Network.onClient("PetHatchResult", (success, message, pets) => {
   busy(false);
   resultMessage(message);
   resultPets(pets);
   resultVersion(resultVersion() + 1);
   if (success) revealPets(selectedEgg(), pets);
  });
 },
 openEgg(id: string, count: number) {
  if (busy() || !getEgg(id) || (count !== 1 && count !== 3 && count !== 8)) return;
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
  shakeEgg(eggId);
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
 setMessage(message: string) {
  resultMessage(message);
  resultVersion(resultVersion() + 1);
 },
};
