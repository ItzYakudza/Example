// server/services/PlayerDataService.ts
import ProfileStore from "@rbxts/profile-store";
import { Players, RunService, DataStoreService } from "@rbxts/services";
import { DEFAULT_PLAYER_DATA, PlayerData } from "shared/data/PlayerData";
import { Network } from "shared/network/Network";
import { DataAction, DataSet } from "shared/network/Actions";
import { getFromPath, setFromPath, pathParent, pathKey, Path } from "shared/utils/Path";
import { deepCopy } from "shared/utils/DeepCopy";
import { migrateData } from "shared/data/Migrations";
import { ServiceModule } from "shared/Bootstrap";
import { Signal } from "shared/utils/Signal";

const PROFILE_STORE_NAME = RunService.IsStudio() ? "Studio" : "Production";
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
	Event: BindableEvent;
	Waiters: number;
	Done: boolean;
	Cancelled: boolean;
	Profile?: PlayerProfile;
}

const profiles = new Map<Player, PlayerProfile>();
const profileLoads = new Map<Player, ProfileLoadState>();

export const PlayerDataService: ServiceModule & {
	usingMock: boolean;
	onChanged: Signal<[player: Player, action: DataSet]>;
	createProfile(player: Player): ProfileStore.Profile<PlayerData> | undefined;
	removeProfile(player: Player): void;
	getProfile(player: Player): ProfileStore.Profile<PlayerData> | undefined;
	getData(player: Player): PlayerData | undefined;
	getPlayerData(targetUserId: number): PlayerData | undefined;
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
		Network.onServerInvoke("GetPlayerData", (_player, userId) => this.getPlayerData(userId));
		Network.onServer("ResetData", (_player) => this.resetData(_player));
	},

	PlayerAdded(player: Player) {
		this.createProfile(player);
	},

	PlayerRemoving(player: Player) {
		this.removeProfile(player);
	},

	createProfile(player: Player): PlayerProfile | undefined {
		const existing = profiles.get(player);
		if (existing) return existing;

		// Параллельный вызов во время загрузки: ждём тот же результат, вторую сессию не открываем
		const pending = profileLoads.get(player);
		if (pending) {
			pending.Waiters++;
			if (!pending.Done) pending.Event.Event.Wait();
			pending.Waiters--;
			if (pending.Done && pending.Waiters === 0) pending.Event.Destroy();
			return pending.Profile;
		}

		const loadState: ProfileLoadState = {
			Event: new Instance("BindableEvent"),
			Waiters: 0,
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

			profile.OnSessionEnd.Connect(() => {
				if (profiles.get(player) !== profile) return;
				profiles.delete(player);
				if (player.IsDescendantOf(Players)) {
					player.Kick("Your data session has ended. Please rejoin.");
				}
			});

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
			loadState.Event.Fire();
			if (loadState.Waiters === 0) loadState.Event.Destroy();
		}
	},

	removeProfile(player: Player) {
		const pending = profileLoads.get(player);
		if (pending) pending.Cancelled = true;

		const profile = profiles.get(player);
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

	getPlayerData(targetUserId: number): PlayerData | undefined {
		const targetPlayer = Players.GetPlayerByUserId(targetUserId);

		if (targetPlayer) {
			const data = this.getData(targetPlayer);
			return data ? deepCopy(data) : undefined;
		}

		// Игрока нет на этом сервере: читаем профиль БЕЗ сессии. StartSessionAsync забрал бы
		// блокировку у настоящего владельца и мог выкинуть игрока, который играет на другом сервере.
		const [ok, view] = pcall(() => ActiveStore.GetAsync(`Player_${targetUserId}`));
		if (!ok || !view) return undefined;
		return deepCopy(view.Data);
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

        const action: DataAction = {
            Type: "Set",
            Path: path,
            Value: value,
            OldValue: oldValue,
        };

        if (typeIs(oldValue, "number") && typeIs(value, "number")) {
            action.Delta = (value as number) - (oldValue as number);
        }

        Network.fireClient("DataUpdate", player, action);
        this.onChanged.fire(player, action);
        return true;
    },

    increment(player: Player, path: Path, amount: number): boolean {
        const data = this.getData(player);
        if (!data) return false;

        const parent = getFromPath<Record<string | number, number>>(data, pathParent(path));
        const key = pathKey(path);

        if (!parent) return false;

        if (typeOf(parent[key]) !== "number") {
            return this.set(player, path, amount);
        }

        const oldValue = parent[key];
        parent[key] += amount;

        const action: DataAction = {
            Type: "Set",
            Path: path,
            Value: parent[key],
            OldValue: oldValue,
            Delta: amount,
        };

        Network.fireClient("DataUpdate", player, action);
        this.onChanged.fire(player, action);
        return true;
    },

    decrement(player: Player, path: Path, amount: number): boolean {
        const data = this.getData(player);
        if (!data) return false;

        const parent = getFromPath<Record<string | number, number>>(data, pathParent(path));
        const key = pathKey(path);

        if (!parent) return false;

        if (typeOf(parent[key]) !== "number") {
            return this.set(player, path, amount);
        }

        const oldValue = parent[key];
        parent[key] -= amount;

        const action: DataAction = {
            Type: "Set",
            Path: path,
            Value: parent[key],
            OldValue: oldValue,
            Delta: -amount,
        };

        Network.fireClient("DataUpdate", player, action);
        this.onChanged.fire(player, action);
        return true;
    },

	incrementMany(player: Player, changes: Array<[Path, number]>): boolean {
		const data = this.getData(player);
		if (!data) return false;

		const actions: DataSet[] = [];
		for (const [path, amount] of changes) {
			const parent = getFromPath<Record<string | number, number>>(data, pathParent(path));
			const key = pathKey(path);
			if (!parent) continue;

			const oldValue = typeOf(parent[key]) === "number" ? parent[key] : 0;
			parent[key] = oldValue + amount;
			actions.push({ Type: "Set", Path: path, Value: parent[key], OldValue: oldValue, Delta: amount });
		}

		if (actions.size() === 0) return false;
		Network.fireClient("DataUpdate", player, { Type: "Batch", Actions: actions });
		for (const action of actions) this.onChanged.fire(player, action);
		return true;
	},

	resetData(player: Player): boolean {
		const profile = this.getProfile(player);
		if (!profile) return false;

		const defaultData = deepCopy(DEFAULT_PLAYER_DATA);

		for (const [key, value] of pairs(defaultData as unknown as object)) {
			(profile.Data as unknown as Record<string, unknown>)[key as string] = deepCopy(value);
		}

		player.Kick("Data has been reset. Please rejoin!");
		return true;
	},
};

