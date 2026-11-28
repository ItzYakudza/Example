// client/controllers/PlayerStateController.ts
import { Network } from "shared/network/Network";
import { PlayerState } from "shared/data/PlayerState";
import { StateAction } from "shared/network/Actions";
import { getFromPath, pathParent, pathKey, Path } from "shared/utils/Path";

let state: PlayerState | undefined;
let initialized = false;

export const PlayerStateController = {
	onChanged: new Instance("BindableEvent"),

	init() {
		Network.onClient("StateUpdate", (...args: unknown[]) => {
			const action = args[0] as StateAction;
			this.apply(action);
		});
	},

	apply(action: StateAction) {
		if (!action) return;

		if (action.Type === "Init" && !initialized) {
			state = action.State;
			initialized = true;
			this.onChanged.Fire(state, action);
			return;
		}

		if (action.Type === "Set" && initialized && state && action.Path) {
			const parent = getFromPath<Record<string | number, unknown>>(state, pathParent(action.Path));
			const key = pathKey(action.Path);

			if (parent) {
				parent[key] = action.Value;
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
};