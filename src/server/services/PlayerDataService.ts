// server/services/PlayerDataService.ts
import ProfileStore from "@rbxts/profile-store";
import { Players, RunService, DataStoreService } from "@rbxts/services";
import { DEFAULT_PLAYER_DATA, PlayerData } from "shared/data/PlayerData";
import { Network } from "shared/network/Network";
import type { DataAction, DataMutation, DataSet } from "shared/network/Actions";
import { getFromPath, setFromPath, pathParent, pathKey, Path } from "shared/utils/Path";
import { createDataArrayPatch, createDataSet } from "shared/data/DataReplication";
import { deepCopy } from "shared/utils/DeepCopy";
import { migrateData } from "shared/data/Migrations";
import { ServiceModule } from "shared/Bootstrap";
import { Signal } from "shared/utils/Signal";
import { addLifetimeTotal } from "shared/data/PlayerTotals";
import type { PlayerTotalKey } from "shared/config/PlayerTotals";
import { isGraphicsMode } from "shared/config/Settings";

function isFiniteNumber(value: number): boolean {
	return value === value && value < math.huge && value > -math.huge;
}

function updateTotals(data: PlayerData, path: Path, oldValue: unknown, newValue: unknown): DataSet | undefined {
	if (path.size() !== 1 || !typeIs(oldValue, "number") || !typeIs(newValue, "number")) return undefined;
	const change = addLifetimeTotal(data, path[0] as string, newValue - oldValue);
	if (!change) return undefined;
	return createDataSet(["Totals", change.Key], change.Value, change.OldValue, change.Delta);
}

function sendMutations(player: Player, actions: DataMutation[]) {
	if (actions.size() === 0) return;
	if (actions.size() === 1) {
		Network.fireClient("DataUpdate", player, actions[0]);
		return;
	}
	Network.fireClient("DataUpdate", player, { Type: "Batch", Actions: actions });
}

function hasNumericKeys(value: unknown): boolean {
	if (!typeIs(value, "table")) return false;
	for (const [key] of pairs(value as object)) if (typeIs(key, "number")) return true;
	return false;
}

const PROFILE_STORE_NAME = RunService.IsStudio() ? "Arena_Studio_v1" : "Arena_Production_v1";
const BaseStore = ProfileStore.New(PROFILE_STORE_NAME, DEFAULT_PLAYER_DATA);

function isApiAccessEnabled(): boolean {
	if (!RunService.IsStudio()) return true;

	const [success] = pcall(() => {
		DataStoreService.GetDataStore("__ApiAccessCheck").GetAsync("_");
	});

	return success;
}

const useMock = RunService.IsStudio() && !isApiAccessEnabled();
const ActiveStore = useMock ? BaseStore.Mock : BaseStore;

if (useMock) {
	warn("[PlayerDataService] Using Mock ProfileStore — data will NOT persist.");
}

type PlayerProfile = ProfileStore.Profile<PlayerData>;

interface ProfileLoadState {
	Ready: Signal<[]>;
	Done: boolean;
	Cancelled: boolean;
	Profile?: PlayerProfile;
}

const profiles = new Map<Player, PlayerProfile>();
const sessionEndConnections = new Map<Player, { Disconnect(): void }>();

const offlineEditLocks = new Map<number, Signal<[]>>();
const profileLoads = new Map<Player, ProfileLoadState>();

export const PlayerDataService: ServiceModule & {
	usingMock: boolean;
	onChanged: Signal<[player: Player, action: DataSet]>;
	createProfile(player: Player): ProfileStore.Profile<PlayerData> | undefined;
	removeProfile(player: Player): void;
	getProfile(player: Player): ProfileStore.Profile<PlayerData> | undefined;
	getData(player: Player): PlayerData | undefined;
	getTotal(player: Player, key: PlayerTotalKey): number;
	getPlayerData(targetUserId: number): PlayerData | undefined;
	getOfflinePlayerData(targetUserId: number): { Data: PlayerData; IsOnline: boolean } | undefined;
	editOfflineProfile(targetUserId: number, edit: (data: PlayerData) => boolean): "Success" | "NotFound" | "Online" | "Busy" | "Failed";
	send(player: Player): boolean;
	set(player: Player, path: Path, value: unknown): boolean;
	increment(player: Player, path: Path, amount: number): boolean;
    decrement(player: Player, path: Path, amount: number): boolean;
	/** Прибавляет несколько чисел одним пакетом: клиент получает все изменения разом. */
	incrementMany(player: Player, changes: Array<[Path, number]>): boolean;
	resetData(player: Player): boolean;
} = {
	Id: "PlayerDataService",
	usingMock: useMock,
	onChanged: new Signal<[player: Player, action: DataSet]>(),

	Init() {
		Network.onServer("SetSoundSettings", (player, soundsEnabled, sfxVolume, musicVolume) => {
			const data = this.getData(player);
			if (!data) return;
			this.set(player, ["Settings", "SoundsEnabled"], soundsEnabled);
			this.set(player, ["Settings", "SfxVolume"], math.clamp(sfxVolume, 0, 1));
			this.set(player, ["Settings", "MusicVolume"], math.clamp(musicVolume, 0, 1));
		});
		Network.onServer("SetGraphicsMode", (player, graphicsMode) => {
			if (!isGraphicsMode(graphicsMode)) return;
			const data = this.getData(player);
			if (!data) return;
			this.set(player, ["Settings", "GraphicsMode"], graphicsMode);
		});
		Network.onServer("SetKeepRarity", (player, keepRarity) => {
			const data = this.getData(player);
			if (!data) return;
			this.set(player, ["Settings", "KeepRarity"], keepRarity);
		});
		Network.onServer("SetHidePets", (player, hidePets) => {
			const data = this.getData(player);
			if (!data) return;
			this.set(player, ["Settings", "HidePets"], hidePets);
		});
		Network.onServerInvoke("GetPlayerData", (player, userId) => {
			// Clients may only request their own profile; never expose another player's full PlayerData.
			if (userId !== player.UserId) return undefined;
			return this.getPlayerData(userId);
		});
	},

	PlayerAdded(player: Player) {
		this.createProfile(player);
	},

	PlayerRemoving(player: Player) {
		this.removeProfile(player);
	},

	Destroy() {
		const activePlayers: Player[] = [];
		for (const [player] of profiles) activePlayers.push(player);
		for (const player of activePlayers) this.removeProfile(player);
		for (const [, load] of profileLoads) load.Cancelled = true;
		for (const [, connection] of sessionEndConnections) connection.Disconnect();
		sessionEndConnections.clear();
		this.onChanged.clear();
	},

	createProfile(player: Player): PlayerProfile | undefined {
		const existing = profiles.get(player);
		if (existing) return existing;

		// An offline admin edit owns a short-lived ProfileStore session.
		// Let it finish before the joining player attempts to load the same key.
		while (offlineEditLocks.has(player.UserId)) {
			offlineEditLocks.get(player.UserId)!.Wait();
			if (!player.IsDescendantOf(Players)) return undefined;
		}

		// Параллельный вызов во время загрузки: ждём тот же результат, вторую сессию не открываем
		const pending = profileLoads.get(player);
		if (pending) {
			if (!pending.Done) pending.Ready.Wait();
			return pending.Profile;
		}

		const loadState: ProfileLoadState = {
			Ready: new Signal<[]>(),
			Done: false,
			Cancelled: false,
		};
		profileLoads.set(player, loadState);

		let loadedProfile: PlayerProfile | undefined;

		try {
			const profile = ActiveStore.StartSessionAsync(`Player_${player.UserId}`, {
				Cancel: () => loadState.Cancelled || !player.IsDescendantOf(Players),
			});

			if (!profile) {
				if (player.IsDescendantOf(Players)) {
					player.Kick("Failed to load your data. Please rejoin.");
				}
				return undefined;
			}

			if (!player.IsDescendantOf(Players)) {
				profile.EndSession();
				return undefined;
			}

			profile.AddUserId(player.UserId);

			// Миграции строго до Reconcile (см. Migrations.ts); при ошибке сессию нужно закрыть
			const [migrated, migrateErr] = pcall(() => {
				migrateData(profile.Data);
				profile.Reconcile();
				// Первый вход: Reconcile выставил FirstJoin = 0 из шаблона
				if (profile.Data.FirstJoin === 0) profile.Data.FirstJoin = os.time();
			});
			if (!migrated) {
				warn(`[PlayerDataService] Migration failed for ${player.Name}: ${migrateErr}`);
				profile.EndSession();
				if (player.IsDescendantOf(Players)) {
					player.Kick("Failed to load your data. Please rejoin.");
				}
				return undefined;
			}

			profiles.set(player, profile);
			loadedProfile = profile;

			const previousConnection = sessionEndConnections.get(player);
			previousConnection?.Disconnect();
			let sessionEndConnection: { Disconnect(): void };
			sessionEndConnection = profile.OnSessionEnd.Connect(() => {
				sessionEndConnection.Disconnect();
				sessionEndConnections.delete(player);
				if (profiles.get(player) !== profile) return;
				profiles.delete(player);
				if (player.IsDescendantOf(Players)) {
					player.Kick("Your data session has ended. Please rejoin.");
				}
			});
			sessionEndConnections.set(player, sessionEndConnection);

			// НЕ шлём Init здесь: клиент запросит через RequestDataSnapshot
			return profile;
		} catch (err) {
			warn(`[PlayerDataService] Failed to load profile for ${player.Name}: ${err}`);
			if (player.IsDescendantOf(Players)) {
				player.Kick("Failed to load your data. Please rejoin.");
			}
			return undefined;
		} finally {
			loadState.Profile = loadedProfile;
			loadState.Done = true;
			profileLoads.delete(player);
			loadState.Ready.fire();
		}
	},

	removeProfile(player: Player) {
		const pending = profileLoads.get(player);
		if (pending) pending.Cancelled = true;

		const profile = profiles.get(player);
		const sessionEndConnection = sessionEndConnections.get(player);
		sessionEndConnection?.Disconnect();
		sessionEndConnections.delete(player);
		if (!profile) return;

		profiles.delete(player);
		profile.EndSession();
	},

	getProfile(player: Player) {
		return profiles.get(player);
	},

	getData(player: Player): PlayerData | undefined {
		return profiles.get(player)?.Data;
	},

	getTotal(player: Player, key: PlayerTotalKey): number {
		return this.getData(player)?.Totals?.[key] ?? 0;
	},

	getPlayerData(targetUserId: number): PlayerData | undefined {
		const targetPlayer = Players.GetPlayerByUserId(targetUserId);
		if (targetPlayer) {
			const data = this.getData(targetPlayer);
			return data ? deepCopy(data) : undefined;
		}
		return this.getOfflinePlayerData(targetUserId)?.Data;
	},

	getOfflinePlayerData(targetUserId: number): { Data: PlayerData; IsOnline: boolean } | undefined {
		const targetPlayer = Players.GetPlayerByUserId(targetUserId);
		if (targetPlayer) {
			const data = this.getData(targetPlayer);
			return data ? { Data: deepCopy(data), IsOnline: true } : undefined;
		}

		// GetAsync is read-only and exposes Profile.Session without stealing its lock.
		const [ok, view] = pcall(() => ActiveStore.GetAsync(`Player_${targetUserId}`));
		if (!ok || !view) return undefined;
		const session = (view as unknown as { Session?: { JobId?: string } }).Session;
		// Normalize the read-only snapshot too, so old saved schemas remain searchable.
		const [migrated] = pcall(() => {
			migrateData(view.Data);
			view.Reconcile();
		});
		if (!migrated) return undefined;
		return { Data: deepCopy(view.Data), IsOnline: session !== undefined };
	},

	editOfflineProfile(
		targetUserId: number,
		edit: (data: PlayerData) => boolean,
	): "Success" | "NotFound" | "Online" | "Busy" | "Failed" {
		if (Players.GetPlayerByUserId(targetUserId)) return "Online";

		// Serialize local edits and make PlayerAdded wait for this short transaction.
		while (offlineEditLocks.has(targetUserId)) {
			offlineEditLocks.get(targetUserId)!.Wait();
			if (Players.GetPlayerByUserId(targetUserId)) return "Online";
		}
		const lock = new Signal<[]>();
		offlineEditLocks.set(targetUserId, lock);

		let result: "Success" | "NotFound" | "Online" | "Busy" | "Failed" = "Failed";
		let profile: PlayerProfile | undefined;
		try {
			const [readOk, view] = pcall(() => ActiveStore.GetAsync(`Player_${targetUserId}`));
			if (!readOk) return "Failed";
			if (!view) return "NotFound";

			// Never ask ProfileStore to acquire a profile already owned by another live server:
			// that would request its session to end and could disconnect the real player.
			const session = (view as unknown as { Session?: { JobId?: string } }).Session;
			if (session !== undefined) return "Online";

			const startedAt = os.clock();
			profile = ActiveStore.StartSessionAsync(`Player_${targetUserId}`, {
				Steal: false,
				Cancel: () => os.clock() - startedAt > 8 || Players.GetPlayerByUserId(targetUserId) !== undefined,
			});
			if (!profile) return Players.GetPlayerByUserId(targetUserId) ? "Online" : "Busy";
			if (!profile.IsActive()) return "Busy";
			if (Players.GetPlayerByUserId(targetUserId)) return "Online";

			// Match the normal player-load pipeline before editing legacy profiles.
			profile.AddUserId(targetUserId);
			const [migrated, migrationError] = pcall(() => {
				migrateData(profile!.Data);
				profile!.Reconcile();
			});
			if (!migrated) {
				warn(`[PlayerDataService] Offline migration failed for ${targetUserId}: ${migrationError}`);
				return "Failed";
			}

			// Do not yield between IsActive() and the mutation.
			const [editOk, accepted] = pcall(() => edit(profile!.Data));
			if (!editOk || !accepted) return "Failed";
			result = "Success";
			return result;
		} catch (err) {
			warn(`[PlayerDataService] Offline profile edit failed for ${targetUserId}: ${err}`);
			return "Failed";
		} finally {
			if (profile) profile.EndSession();
			offlineEditLocks.delete(targetUserId);
			lock.fire();
		}
	},

	send(player: Player): boolean {
		const data = this.getData(player);
		if (!data) return false;

		const action: DataAction = {
			Type: "Init",
			Data: deepCopy(data),
		};

		Network.fireClient("DataUpdate", player, action);
		return true;
	},

	set(player: Player, path: Path, value: unknown): boolean {
		const data = this.getData(player);
		if (!data) return false;

		const oldValue = getFromPath<unknown>(data, path);
		if (!setFromPath(data, path, value)) return false;
		const totalAction = updateTotals(data, path, oldValue, value);
		const action = createDataSet(path, value, oldValue);
		const isArrayPath = path[0] === "Pets" || hasNumericKeys(oldValue) || hasNumericKeys(value);
		const mutations: DataMutation[] = [];

		if (isArrayPath) {
			const patch = createDataArrayPatch(path, oldValue as defined[], value as defined[]);
			if (patch.Changes.size() > 0) mutations.push(patch);
		} else {
			mutations.push(action);
		}
		if (totalAction) mutations.push(totalAction);

		sendMutations(player, mutations);
		this.onChanged.fire(player, action);
		if (totalAction) this.onChanged.fire(player, totalAction);
		return true;
	},

    increment(player: Player, path: Path, amount: number): boolean {
        const data = this.getData(player);
        if (!data || !isFiniteNumber(amount)) return false;

        const parent = getFromPath<Record<string | number, number>>(data, pathParent(path));
        const key = pathKey(path);
        if (!parent || typeOf(parent[key]) !== "number") return false;

        const oldValue = parent[key];
        const nextValue = oldValue + amount;
        if (!isFiniteNumber(nextValue)) return false;
        parent[key] = nextValue;

        const totalAction = updateTotals(data, path, oldValue, nextValue);
        const action = createDataSet(path, nextValue, oldValue, amount);
        const mutations: DataMutation[] = [action];
        if (totalAction) mutations.push(totalAction);

        sendMutations(player, mutations);
        this.onChanged.fire(player, action);
        if (totalAction) this.onChanged.fire(player, totalAction);
        return true;
    },

    decrement(player: Player, path: Path, amount: number): boolean {
        const data = this.getData(player);
        if (!data || !isFiniteNumber(amount) || amount < 0) return false;

        const parent = getFromPath<Record<string | number, number>>(data, pathParent(path));
        const key = pathKey(path);
        if (!parent || typeOf(parent[key]) !== "number") return false;

        const oldValue = parent[key];
        if (oldValue < amount) return false;
        const nextValue = oldValue - amount;
        parent[key] = nextValue;

        const totalAction = updateTotals(data, path, oldValue, nextValue);
        const action = createDataSet(path, nextValue, oldValue, -amount);
        const mutations: DataMutation[] = [action];
        if (totalAction) mutations.push(totalAction);

        sendMutations(player, mutations);
        this.onChanged.fire(player, action);
        if (totalAction) this.onChanged.fire(player, totalAction);
        return true;
    },

	incrementMany(player: Player, changes: Array<[Path, number]>): boolean {
		const data = this.getData(player);
		if (!data) return false;

		// Validate the full batch before mutating anything: a bad later entry must not leave
		// earlier entries changed without a matching replication packet.
		for (const [path, amount] of changes) {
			if (!isFiniteNumber(amount)) return false;
			const parent = getFromPath<Record<string | number, number>>(data, pathParent(path));
			if (!parent) return false;
			const key = pathKey(path);
			const oldValue = typeOf(parent[key]) === "number" ? parent[key] : 0;
			if (!isFiniteNumber(oldValue + amount)) return false;
		}

		const actions: DataSet[] = [];
		const totalActions: DataSet[] = [];
		for (const [path, amount] of changes) {
			const parent = getFromPath<Record<string | number, number>>(data, pathParent(path))!;
			const key = pathKey(path);
			const oldValue = typeOf(parent[key]) === "number" ? parent[key] : 0;
			const nextValue = oldValue + amount;
			parent[key] = nextValue;
			const totalAction = updateTotals(data, path, oldValue, nextValue);
			if (totalAction) totalActions.push(totalAction);
			actions.push(createDataSet(path, nextValue, oldValue, amount));
		}

		if (actions.size() === 0) return false;
		const mutations: DataMutation[] = [];
		for (const action of actions) mutations.push(action);
		for (const action of totalActions) mutations.push(action);
		sendMutations(player, mutations);
		for (const action of actions) this.onChanged.fire(player, action);
		for (const action of totalActions) this.onChanged.fire(player, action);
		return true;
	},

	resetData(player: Player): boolean {
		const profile = this.getProfile(player);
		if (!profile || !player.IsDescendantOf(Players)) return false;

		const defaultData = deepCopy(DEFAULT_PLAYER_DATA);
		for (const [key, value] of pairs(defaultData as unknown as object)) {
			(profile.Data as unknown as Record<string, unknown>)[key as string] = deepCopy(value);
		}

		// Release the owning ProfileStore session before kicking, so the reset is committed
		// by the server that actually owns the profile instead of racing PlayerRemoving.
		profiles.delete(player);
		profile.EndSession();
		player.Kick("Data has been reset. Please rejoin!");
		return true;
	},
};
