import { Players, ReplicatedStorage, RunService, Workspace } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PetRecord } from "shared/data/PlayerData";
import { MAX_EQUIPPED_PETS } from "shared/config/Pets";
import { followerKey, getPivot, preparePet, setPivot } from "./PetVisuals";

const followerPool = new Map<string, Instance[]>();
interface ActiveFollower { Key: string; Instance: Instance; RecordId: string; }
interface PlayerFollowerState { Player: Player; Folder: Folder; Followers: ActiveFollower[]; LastUpdate: number; }
const playerFollowers = new Map<number, PlayerFollowerState>();
const visualSnapshots = new Map<number, PetRecord[]>();
let localPetsFolder: Folder | undefined;
let lastFollowerSync = 0;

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
 for (const record of pets) if (record.Equipped && equipped.size() < MAX_EQUIPPED_PETS) equipped.push(record);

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

function init() {
 ensureLocalPetsFolder();
 Network.onClient("PetVisualsUpdate", (userId, username, pets) => {
  visualSnapshots.set(userId, pets);
  const player = Players.GetPlayerByUserId(userId);
  if (!player || player.Name !== username) return;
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
}
export const PetFollowerController = { init };
