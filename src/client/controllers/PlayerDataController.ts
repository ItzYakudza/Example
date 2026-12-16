// client/controllers/PlayerDataController.ts
import { Network } from "shared/network/Network";
import { PlayerData } from "shared/data/PlayerData";
import { DataAction, DataInit, DataSet } from "shared/network/Actions";
import { getFromPath, Path } from "shared/utils/Path";
import { applyDataArrayPatch, applyDataSet } from "shared/data/DataReplication";
import { Signal } from "shared/utils/Signal";
import { ServiceModule } from "shared/Bootstrap";

let data: PlayerData | undefined;

export const PlayerDataController: ServiceModule & {
	/**
	 * Вызывается после Init и после каждого применённого Set.
	 * data это живая таблица контроллера: слушатели её читают, но не меняют.
	 */
	onChanged: Signal<[data: PlayerData, action: DataInit | DataSet]>;
	apply(action: DataAction): void;
	getData(targetUserId?: number): PlayerData | undefined;
	get<T>(path: Path): T | undefined;
	isReady(): boolean;
} = {
	Id: "PlayerDataController",

	onChanged: new Signal<[data: PlayerData, action: DataInit | DataSet]>(),

	Init() {
		Network.onClient("DataUpdate", (action) => this.apply(action));
	},

	apply(action: DataAction) {
		if (action.Type === "Batch") {
			for (const sub of action.Actions) this.apply(sub);
			return;
		}

		if (action.Type === "Init") {
			data = action.Data;
			this.onChanged.fire(action.Data, action);
			return;
		}

		// Updates before the initial snapshot are ignored; Init will contain the current state.
		if (data === undefined) return;

		if (action.Type === "ArrayPatch") {
			if (!applyDataArrayPatch(data, action)) return;
			// This is an in-process notification only. The RemoteEvent carried the compact patch;
			// local subscribers keep the established Set contract and can read the patched array.
			this.onChanged.fire(data, {
				Type: "Set",
				Path: action.Path,
				Value: getFromPath<unknown>(data, action.Path),
			});
			return;
		}

		const update = applyDataSet(data, action);
		if (!update.Applied) return;

		this.onChanged.fire(data, {
			Type: "Set",
			Path: action.Path,
			Value: action.Value,
			OldValue: update.OldValue,
			Delta: update.Delta,
		});
	},

	getData(targetUserId?: number): PlayerData | undefined {
		if (targetUserId !== undefined) {
			return Network.invokeServer("GetPlayerData", targetUserId);
		}
		return data;
	},

	get<T>(path: Path): T | undefined {
		return getFromPath<T>(data, path);
	},

	isReady(): boolean {
		return data !== undefined;
	},

	Destroy() {
		this.onChanged.clear();
		data = undefined;
	},
};
