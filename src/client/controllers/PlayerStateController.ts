// client/controllers/PlayerStateController.ts
import { Network } from "shared/network/Network";
import { PlayerState } from "shared/data/PlayerState";
import { StateAction } from "shared/network/Actions";
import { getFromPath, Path } from "shared/utils/Path";
import { applyDataSet } from "shared/data/DataReplication";
import { Signal } from "shared/utils/Signal";
import { ServiceModule } from "shared/Bootstrap";

let state: PlayerState | undefined;

export const PlayerStateController: ServiceModule & {
	/** Вызывается после Init и после каждого применённого Set. state это живая таблица: не менять. */
	onChanged: Signal<[state: PlayerState, action: StateAction]>;
	apply(action: StateAction): void;
	getState(): PlayerState | undefined;
	get<T>(path: Path): T | undefined;
	isReady(): boolean;
} = {
	Id: "PlayerStateController",
	DependsOn: ["PlayerDataController"],

	onChanged: new Signal<[state: PlayerState, action: StateAction]>(),

	Init() {
		Network.onClient("StateUpdate", (action) => this.apply(action));
	},

	apply(action: StateAction) {
		if (action.Type === "Init") {
			state = action.State;
			this.onChanged.fire(action.State, action);
			return;
		}

		// Set до первого Init игнорируем: актуальное состояние придёт в Init
		if (state === undefined) return;

		const update = applyDataSet(state, action);
		if (!update.Applied) return;

		this.onChanged.fire(state, {
			Type: "Set",
			Path: action.Path,
			Value: action.Value,
			OldValue: update.OldValue,
		});
	},

	getState(): PlayerState | undefined {
		return state;
	},

	get<T>(path: Path): T | undefined {
		return getFromPath<T>(state, path);
	},

	isReady(): boolean {
		return state !== undefined;
	},

	Destroy() {
		this.onChanged.clear();
		state = undefined;
	},
};
