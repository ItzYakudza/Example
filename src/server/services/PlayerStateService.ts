import { DEFAULT_PLAYER_STATE, PlayerState } from "shared/data/PlayerState";
import { Network } from "shared/network/Network";
import { StateAction } from "shared/network/Actions";
import { getFromPath, setFromPath, pathParent, pathKey, Path } from "shared/utils/Path";
import { deepCopy } from "shared/utils/DeepCopy";

const states = new Map<Player, PlayerState>();

export const PlayerStateService = {
	DEFAULT_STATE: deepCopy(DEFAULT_PLAYER_STATE),

	create(player: Player): PlayerState {
		const state = deepCopy(DEFAULT_PLAYER_STATE);
		states.set(player, state);
		this.send(player);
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
			State: state,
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