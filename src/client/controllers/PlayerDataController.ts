// client/controllers/PlayerDataController.ts
import { Network } from "shared/network/Network";
import { PlayerData } from "shared/data/PlayerData";
import { DataAction } from "shared/network/Actions";
import { getFromPath, pathParent, pathKey, Path } from "shared/utils/Path";

let data: PlayerData | undefined;
let initialized = false;

export const PlayerDataController = {
	onChanged: new Instance("BindableEvent"),

	init() {
		Network.onClient("DataUpdate", (...args: unknown[]) => {
			const action = args[0] as DataAction;
			this.apply(action);
		});
	},

	apply(action: DataAction) {
		if (!action) return;

		if (action.Type === "Init" && !initialized) {
			data = action.Data;
			initialized = true;
			this.onChanged.Fire(data, action);
			return;
		}

		if (action.Type === "Set" && initialized && data && action.Path) {
			const parent = getFromPath<Record<string | number, unknown>>(data, pathParent(action.Path));
			const key = pathKey(action.Path);

			if (parent) {
				parent[key] = action.Value;
				this.onChanged.Fire(data, action);
			}
		}
	},

	getData(targetUserId?: number): PlayerData | undefined {
		if (targetUserId !== undefined) {
			return Network.invokeServer("GetPlayerData", targetUserId) as PlayerData | undefined;
		}
		return initialized ? data : undefined;
	},

	get<T>(path: Path): T | undefined {
		if (!initialized || !data) return undefined;
		return getFromPath<T>(data, path);
	},
};