// server/services/PlayerStateService.ts
import { DEFAULT_PLAYER_STATE, PlayerState } from "shared/data/PlayerState";
import { Network } from "shared/network/Network";
import { StateAction } from "shared/network/Actions";
import { getFromPath, setFromPath, pathParent, pathKey, Path } from "shared/utils/Path";
import { deepCopy } from "shared/utils/DeepCopy";
import { ServiceModule } from "shared/Bootstrap";

const states = new Map<Player, PlayerState>();

export const PlayerStateService: ServiceModule & {
	DEFAULT_STATE: PlayerState;
	create(player: Player): PlayerState;
	remove(player: Player): void;
	getState(player: Player): PlayerState | undefined;
	send(player: Player): boolean;
	set(player: Player, path: Path, value: unknown): boolean;
	increment(player: Player, path: Path, amount: number): boolean;
} = {
	Id: "PlayerStateService",
	DEFAULT_STATE: deepCopy(DEFAULT_PLAYER_STATE),

	Init() {
		// RequestDataSnapshot обрабатывается в PlayerDataService;
		// state шлём из того же места через sendSnapshot ниже, либо отдельным invoke.
		// Для простоты: PlayerDataService.RequestDataSnapshot вызывает и state.send.
	},

	PlayerAdded(player: Player) {
		this.create(player);
	},

	PlayerRemoving(player: Player) {
		this.remove(player);
	},

	create(player: Player): PlayerState {
		const existing = states.get(player);
		if (existing) return existing;

		const state = deepCopy(DEFAULT_PLAYER_STATE);
		states.set(player, state);
		// НЕ шлём Init — клиент запросит снимок
		return state;
	},

	remove(player: Player) {
		states.delete(player);
	},

	getState(player: Player): PlayerState | undefined {
		return states.get(player);
	},

	send(player: Player): boolean {
		const state = this.getState(player);
		if (!state) return false;

		const action: StateAction = {
			Type: "Init",
			State: deepCopy(state),
		};

		Network.fireClient("StateUpdate", player, action);
		return true;
	},

	set(player: Player, path: Path, value: unknown): boolean {
		const state = this.getState(player);
		if (!state) return false;
		if (!setFromPath(state, path, value)) return false;

		const action: StateAction = {
			Type: "Set",
			Path: path,
			Value: value,
		};

		Network.fireClient("StateUpdate", player, action);
		return true;
	},

	increment(player: Player, path: Path, amount: number): boolean {
		const state = this.getState(player);
		if (!state) return false;

		const parent = getFromPath<Record<string | number, number>>(state, pathParent(path));
		const key = pathKey(path);

		if (!parent || typeOf(parent[key]) !== "number") return false;

		parent[key] += amount;

		const action: StateAction = {
			Type: "Set",
			Path: path,
			Value: parent[key],
		};

		Network.fireClient("StateUpdate", player, action);
		return true;
	},
};

