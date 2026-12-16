// server/services/PlayerStateService.ts
import { DEFAULT_PLAYER_STATE, PlayerState } from "shared/data/PlayerState";
import { Network } from "shared/network/Network";
import { StateAction } from "shared/network/Actions";
import { createDataSet } from "shared/data/DataReplication";
import { deepCopy } from "shared/utils/DeepCopy";
import { ServiceModule } from "shared/Bootstrap";

const states = new Map<Player, PlayerState>();

export const PlayerStateService: ServiceModule & {
	DEFAULT_STATE: PlayerState;
	create(player: Player): PlayerState;
	remove(player: Player): void;
	getState(player: Player): PlayerState | undefined;
	send(player: Player): boolean;
	set(player: Player, key: keyof PlayerState, value: PlayerState[keyof PlayerState]): boolean;
} = {
	Id: "PlayerStateService",
	DEFAULT_STATE: deepCopy(DEFAULT_PLAYER_STATE),

	Init() {
		Network.onServer("SetAutoOpen", (player, enabled) => {
			this.set(player, "AutoOpen", enabled);
		});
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

	set(player: Player, key: keyof PlayerState, value: PlayerState[keyof PlayerState]): boolean {
		const state = this.getState(player);
		if (!state || key !== "AutoOpen" || !typeIs(value, "boolean")) return false;

		const oldValue = state[key];
		if (oldValue === value) return true;
		state[key] = value;

		const action: StateAction = createDataSet([key], value, oldValue);
		Network.fireClient("StateUpdate", player, action);
		return true;
	},

	Destroy() {
		states.clear();
	},
};
