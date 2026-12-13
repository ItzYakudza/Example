// client/controllers/PlayerDataController.ts
import { Network } from "shared/network/Network";
import { PlayerData } from "shared/data/PlayerData";
import { DataAction, DataArrayPatch, DataInit, DataSet } from "shared/network/Actions";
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
	onChanged: Signal<[data: PlayerData, action: DataInit | DataSet | DataArrayPatch]>;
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
			if (applyDataArrayPatch(data, action)) this.onChanged.fire(data, action);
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
};
