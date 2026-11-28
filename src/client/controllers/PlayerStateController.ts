// client/controllers/PlayerStateController.ts
import { Network } from "shared/network/Network";
import { PlayerState } from "shared/data/PlayerState";
import { StateAction } from "shared/network/Actions";
import { getFromPath, setFromPath, Path } from "shared/utils/Path";
import { ServiceModule } from "shared/Bootstrap";

let state: PlayerState | undefined;
let initialized = false;

export const PlayerStateController: ServiceModule & {
	onChanged: BindableEvent;
	apply(action: StateAction): void;
	getState(): PlayerState | undefined;
	get<T>(path: Path): T | undefined;
	isReady(): boolean;
} = {
	Id: "PlayerStateController",
	DependsOn: ["PlayerDataController"],

	onChanged: new Instance("BindableEvent"),

	Init() {
		Network.onClient("StateUpdate", (...args: unknown[]) => {
			const action = args[0] as StateAction;
			this.apply(action);
		});
	},

	apply(action: StateAction) {
		if (!action) return;

		if (action.Type === "Init") {
			state = action.State;
			initialized = true;
			this.onChanged.Fire(state, action);
			return;
		}

		if (action.Type === "Set" && initialized && state && action.Path) {
			const oldValue = getFromPath<unknown>(state, action.Path);
			if (action.OldValue === undefined) {
				action.OldValue = oldValue;
			}

			const ok = setFromPath(state, action.Path, action.Value);
			if (ok) {
				this.onChanged.Fire(state, action);
			}
		}
	},

	getState(): PlayerState | undefined {
		return initialized ? state : undefined;
	},

	get<T>(path: Path): T | undefined {
		if (!initialized || !state) return undefined;
		return getFromPath<T>(state, path);
	},

	isReady(): boolean {
		return initialized;
	},
};