import { EventsController } from "client/controllers/EventsController";
import { teamPosition } from "shared/config/Arena";
import type { ArenaScene } from "shared/data/PlayerState";
import { Players, RunService, Workspace } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { Connector } from "shared/Connector";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import type { HidePets } from "shared/config/Settings";
import type { PetRecord } from "shared/data/PetStacks";
import { flattenPetStacks } from "shared/data/PetStacks";
import { MAX_EQUIPPED_PETS, PET_FOLLOW, PetMovementType, getPet } from "shared/config/Pets";
import {
	addPetInfo, addPetOutline, applyLook, clearLook, collectParts, createPetModel, followerKey, getExtents, getPivot, getPrimary, preparePet, setPivot,
} from "./PetVisuals";

const PET_ROOT_NAME = "LocalPets";
const POOL_LIMIT_PER_KEY = 6;
const POOL_LIMIT_TOTAL = 48;

interface Follower {
	RecordId: string;
	Key: string;
	Movement: PetMovementType;
	Height: number;
	Width: number;
	Depth: number;
	WalkBlend: number;
	Phase: number;
	AnimationSpeed: number;
	Model: Model;
	Parts: BasePart[];
	/** True until the pet has been placed ordered to its owner for the first time. */
	Fresh: boolean;
	Hidden: boolean;
	GroundY: number;
	NextGroundCheck: number;
}
interface OwnerState {
	Player: Player;
	Model: Model;
	Followers: Follower[];
	Accumulator: number;
}

const followerPool = new Map<string, Model[]>();
const owners = new Map<number, OwnerState>();
const snapshots = new Map<number, PetRecord[]>();
let lifecycle = new Connector();
const playerLifecycles = new Map<number, Connector>();
let pooledModelCount = 0;
let initialized = false;
let started = false;
let animationTime = 0;
const rayParams = new RaycastParams();
rayParams.FilterType = Enum.RaycastFilterType.Exclude;
let petRoot: Folder | undefined;

// ---------------------------------------------------------------------------
// Scene objects
// ---------------------------------------------------------------------------
function ensureRoot(): Folder {
	if (petRoot && petRoot.Parent) return petRoot;
	const existing = Workspace.FindFirstChild(PET_ROOT_NAME);
	if (existing && existing.IsA("Folder")) petRoot = existing;
	else {
		petRoot = new Instance("Folder");
		petRoot.Name = PET_ROOT_NAME;
		petRoot.Parent = Workspace;
	}
	return petRoot;
}

/** Ground checks must ignore every pet and every character, otherwise pets would stand on players. */
function rebuildRayFilter() {
	const ignored: Instance[] = [ensureRoot()];
	for (const player of Players.GetPlayers()) if (player.Character) ignored.push(player.Character);
	rayParams.FilterDescendantsInstances = ignored;
}

function ensureOwner(player: Player): OwnerState {
	let state = owners.get(player.UserId);
	if (state && state.Model.Parent) {
		if (!state.Model.FindFirstChild("PetOutline")) addPetOutline(state.Model);
		return state;
	}

	const root = ensureRoot();
	root.FindFirstChild(tostring(player.UserId))?.Destroy();

	const model = new Instance("Model");
	model.Name = tostring(player.UserId);
	model.Parent = root;
	addPetOutline(model);

	if (state) {
		state.Model = model;
		return state;
	}

	state = { Player: player, Model: model, Followers: [], Accumulator: 0 };
	owners.set(player.UserId, state);
	return state;
}

function shouldHideForPreference(state: OwnerState): boolean {
	const mode = PlayerDataController.get<HidePets>(["Settings", "HidePets"]) ?? "Off";
	if (mode === "All") return true;
	return mode === "Others" && state.Player.UserId !== Players.LocalPlayer.UserId;
}

function applyVisibilityPreferences() {
	for (const [, state] of owners) {
		const hidden = shouldHideForPreference(state);
		for (const follower of state.Followers) setHidden(follower, hidden || follower.Fresh);
	}
}

function setHidden(follower: Follower, hidden: boolean) {
	if (follower.Hidden === hidden) return;
	follower.Hidden = hidden;
	const value = hidden ? 1 : 0;
	for (const part of follower.Parts) part.LocalTransparencyModifier = value;
}

// ---------------------------------------------------------------------------
// Pooling and syncing
// ---------------------------------------------------------------------------
function acquireFollower(record: PetRecord, ownerModel: Model): Follower {
	const key = followerKey(record);
	const pool = followerPool.get(key);
	let model: Model;
	if (pool && pool.size() > 0) {
		model = pool.pop()!;
		pooledModelCount = math.max(0, pooledModelCount - 1);
		if (pool.size() === 0) followerPool.delete(key);
	} else model = createPetModel(record.PetId, record.Variant);
	preparePet(model);
	const extents = getExtents(model);
	applyLook(model, record);
	addPetInfo(model, record.PetId);
	const parts = collectParts(model);
	model.Name = record.PetId + "_" + record.Id;
	model.Parent = ownerModel;

	const follower: Follower = {
		RecordId: record.Id,
		Key: key,
		Movement: getPet(record.PetId)?.Movement ?? "Walk",
		Height: extents.Y,
		Width: extents.X,
		Depth: extents.Z,
		WalkBlend: 0,
		Phase: math.random() * math.pi * 2,
		AnimationSpeed: 2.4 + math.random() * 1.2,
		Model: model,
		Parts: parts,
		Fresh: true,
		Hidden: false,
		GroundY: 0,
		NextGroundCheck: 0,
	};
	setHidden(follower, true); // shown by the first update, once it stands ordered to the owner
	return follower;
}

function releaseFollower(follower: Follower) {
	clearLook(follower.Model);
	setHidden(follower, false);
	follower.Model.Parent = undefined;
	const pool = followerPool.get(follower.Key) ?? [];
	if (pool.size() < POOL_LIMIT_PER_KEY && pooledModelCount < POOL_LIMIT_TOTAL) {
		pool.push(follower.Model);
		followerPool.set(follower.Key, pool);
		pooledModelCount++;
	} else follower.Model.Destroy();
}

function syncOwner(player: Player, records: PetRecord[]) {
	const state = ensureOwner(player);
	const wanted: PetRecord[] = [];
	for (const record of records) if (record.Equipped && wanted.size() < MAX_EQUIPPED_PETS) wanted.push(record);
	wanted.sort((a, b) => (a.EquippedAt ?? 0) < (b.EquippedAt ?? 0));

	const ordered: Follower[] = [];
	const reused = new Set<string>();
	for (const record of wanted) {
		const key = followerKey(record);
		const existing = state.Followers.find(follower => follower.RecordId === record.Id && follower.Key === key);
		if (existing) {
			reused.add(existing.RecordId);
			ordered.push(existing);
		} else ordered.push(acquireFollower(record, state.Model));
	}
	for (const follower of state.Followers) if (!reused.has(follower.RecordId)) releaseFollower(follower);
	state.Followers = ordered;
}

function removeOwner(userId: number) {
	const state = owners.get(userId);
	if (state) {
		for (const follower of state.Followers) {
			clearLook(follower.Model);
			follower.Model.Destroy();
		}
		state.Model.Destroy();
		owners.delete(userId);
	}
	snapshots.delete(userId);
}

// ---------------------------------------------------------------------------
// Per-frame movement
// ---------------------------------------------------------------------------
const arenas = new Map<number, ArenaScene>();

function updateFollowers(deltaTime: number) {
	animationTime += deltaTime;
	const camera = Workspace.CurrentCamera;
	if (!camera) return;
	const now = os.clock();

	for (const [, state] of owners) {
		const count = state.Followers.size();
		if (count === 0) continue;
		const root = state.Player.Character?.FindFirstChild("HumanoidRootPart");
		if (!root || !root.IsA("BasePart")) continue;


		const arena = arenas.get(state.Player.UserId);
		const distance = (arena?.Center.Position ?? root.Position).sub(camera.CFrame.Position).Magnitude;
		const far = distance > PET_FOLLOW.CullDistance;
		const preferenceHidden = shouldHideForPreference(state);
		for (let i = 0; i < count; i++) {
			const fighter = state.Followers[i];
			setHidden(fighter, preferenceHidden || far || fighter.Fresh || arena?.KnockedOut.includes(i) === true);
		}
		if (far) continue;

		// Distant owners are simulated at ~5 Hz with a larger step; nearby ones every frame.
		state.Accumulator += deltaTime;
		const near = distance <= PET_FOLLOW.NearDistance;
		if (!near && state.Accumulator < 0.2) continue;
		const step = state.Accumulator;
		state.Accumulator = 0;
		const alpha = 1 - math.exp(-(near ? 4.5 : 2.8) * step);

		const velocity = root.AssemblyLinearVelocity;
		const horizontalSpeed = new Vector3(velocity.X, 0, velocity.Z).Magnitude;
		const moving = !arena && horizontalSpeed > 0.75;
		const look = root.CFrame.LookVector;
		const flatLook = new Vector3(look.X, 0, look.Z);
		const forward = arena ? arena.Center.LookVector.mul(-1) : flatLook.Magnitude > 0.01 ? flatLook.Unit : new Vector3(0, 0, -1);

		// Formation follows the exact equip order. Walk/Flying only changes movement animation.
		const right = forward.Cross(new Vector3(0, 1, 0)).Unit;
		const rowWidth = math.max(1, PET_FOLLOW.PerRow);
		const rowGap = 0.65;
		const curvature = 0.025;
		let nextRowDepth = 0;

		const updateFormation = (followers: Follower[]) => {
			for (let rowStart = 0; rowStart < followers.size(); rowStart += rowWidth) {
				const rowEnd = math.min(rowStart + rowWidth, followers.size());
				let totalWidth = 0;
				let maxDepth = 0;
				for (let i = rowStart; i < rowEnd; i++) {
					const follower = followers[i];
					totalWidth += math.max(follower.Width, 1);
					maxDepth = math.max(maxDepth, follower.Depth);
				}
				totalWidth += rowGap * math.max(0, rowEnd - rowStart - 1);
				let cursorX = -totalWidth * 0.5;

				for (let i = rowStart; i < rowEnd; i++) {
					const follower = followers[i];
					const flying = follower.Movement === "Flying";
					const width = math.max(follower.Width, 1);
					const sideways = cursorX + width * 0.5;
					cursorX += width + rowGap;

					// The quadratic offset makes the row curve forward at both ends.
					const curveOffset = math.min(sideways * sideways * curvature, PET_FOLLOW.RowSpacing * 0.75);
					const depth = PET_FOLLOW.BehindOffset + nextRowDepth - curveOffset;
					const flat = arena
						? teamPosition(arena.Center, count, i)
						: root.Position.add(right.mul(sideways)).sub(forward.mul(depth));

					if (arena) follower.GroundY = arena.Center.Position.Y + 0.1;
					else if (follower.Fresh || now >= follower.NextGroundCheck) {
						const hit = Workspace.Raycast(new Vector3(flat.X, root.Position.Y + 3, flat.Z), new Vector3(0, -30, 0), rayParams);
						follower.GroundY = hit?.Position.Y ?? root.Position.Y - 3;
						follower.NextGroundCheck = now + 0.12 + math.random() * 0.06;
					}
					const primary = getPrimary(follower.Model);
					const rootHalfHeight = primary ? primary.Size.Y * 0.5 : 0;
					const walkTarget = moving ? 1 : 0;
					const blendAlpha = 1 - math.exp(-8 * step);
					follower.WalkBlend += (walkTarget - follower.WalkBlend) * blendAlpha;

					const verticalOffset = flying
						? rootHalfHeight + follower.Height * 0.25 + PET_FOLLOW.HoverHeight * 0.5 + math.sin(animationTime * follower.AnimationSpeed + follower.Phase) * PET_FOLLOW.BobHeight
						: rootHalfHeight;
					const position = new Vector3(flat.X, follower.GroundY + verticalOffset, flat.Z);
					const gait = animationTime * 8 + follower.Phase;
					const roll = flying ? 0 : math.sin(gait) * 0.16 * follower.WalkBlend;
					const target = CFrame.lookAt(position, position.add(forward)).mul(CFrame.Angles(0, 0, roll));

					const current = getPivot(follower.Model);
					if (follower.Fresh || current.Position.sub(position).Magnitude > 60) {
						setPivot(follower.Model, target);
						follower.Fresh = false;
						setHidden(follower, preferenceHidden || arena?.KnockedOut.includes(i) === true);
					} else setPivot(follower.Model, current.Lerp(target, alpha));
				}
				nextRowDepth += maxDepth + PET_FOLLOW.RowSpacing;
			}
		};

		updateFormation(state.Followers);
	}
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
function watchPlayer(player: Player) {
	if (playerLifecycles.has(player.UserId)) return;
	const scope = lifecycle.child();
	playerLifecycles.set(player.UserId, scope);
	scope.connect(player.CharacterAdded, () => {
		// A respawn teleports the owner: pets must re-snap instead of flying across the map.
		const state = owners.get(player.UserId);
		if (state) for (const follower of state.Followers) follower.Fresh = true;
		scope.spawn(rebuildRayFilter);
	});
	scope.connect(player.CharacterRemoving, () => scope.spawn(rebuildRayFilter));
	const records = snapshots.get(player.UserId);
	if (records) syncOwner(player, records);
}

/** Registers listeners only. Anything that yields lives in start(). */
function init() {
	if (initialized) return;
	initialized = true;
	lifecycle.add(EventsController.onScene.connect(scene => { arenas.set(scene.UserId, scene); }));
	ensureRoot();
	lifecycle.own(Network.onClient("PetVisualsUpdate", (userId, username, pets) => {
		const player = Players.GetPlayerByUserId(userId);
		if (!player || player.Name !== username) {
			if (pets.size() === 0) removeOwner(userId);
			return;
		}
		if (userId === Players.LocalPlayer.UserId) return; // the localData player is driven by their own data
		snapshots.set(userId, pets);
		syncOwner(player, pets);
	}));

	lifecycle.connect(Players.PlayerAdded, watchPlayer);
	lifecycle.connect(Players.PlayerRemoving, player => {
		playerLifecycles.get(player.UserId)?.dispose();
		playerLifecycles.delete(player.UserId);
		arenas.delete(player.UserId);
		removeOwner(player.UserId);
		lifecycle.spawn(rebuildRayFilter);
	});

	lifecycle.add(PlayerDataController.onChanged.connect((data, action) => {
		if (action.Type !== "Init" && action.Path[0] !== "Pets" && !(action.Path[0] === "Settings" && action.Path[1] === "HidePets")) return;
		if (action.Type === "Set" && action.Path[0] === "Settings") {
			applyVisibilityPreferences();
			return;
		}
		const pets = flattenPetStacks(data.Pets);
		snapshots.set(Players.LocalPlayer.UserId, pets);
		syncOwner(Players.LocalPlayer, pets);
	}));

	lifecycle.connect(RunService.PreRender, updateFollowers);
}

function destroy() {
	lifecycle.dispose();
	for (const [, scope] of playerLifecycles) scope.dispose();
	playerLifecycles.clear();
	const userIds: number[] = [];
	for (const [userId] of owners) userIds.push(userId);
	for (const userId of userIds) removeOwner(userId);
	for (const [, pool] of followerPool) for (const model of pool) model.Destroy();
	followerPool.clear();
	snapshots.clear();
	arenas.clear();
	pooledModelCount = 0;
	rayParams.FilterDescendantsInstances = [];
	lifecycle = new Connector();
	petRoot = undefined;
	initialized = false;
	started = false;
}

function start() {
	if (started) return;
	started = true;
	for (const player of Players.GetPlayers()) watchPlayer(player);
	rebuildRayFilter();

	const localData = PlayerDataController.getData();
	if (localData) {
		const localPets = flattenPetStacks(localData.Pets);
		snapshots.set(Players.LocalPlayer.UserId, localPets);
		syncOwner(Players.LocalPlayer, localPets);
	}

	for (const snapshot of Network.invokeServer("RequestPetVisuals") ?? []) {
		if (snapshot.UserId === Players.LocalPlayer.UserId || snapshots.has(snapshot.UserId)) continue;
		snapshots.set(snapshot.UserId, snapshot.Pets);
		const player = Players.GetPlayerByUserId(snapshot.UserId);
		if (player) syncOwner(player, snapshot.Pets);
	}
}

export const PetFollowerController = { init, start, destroy };
