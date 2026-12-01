// client/controllers/PlayerDataController.ts
import { Network } from "shared/network/Network";
import { PlayerData } from "shared/data/PlayerData";
import { DataAction, DataInit, DataSet } from "shared/network/Actions";
import { getFromPath, setFromPath, Path } from "shared/utils/Path";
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

		// Set до первого Init игнорируем: актуальные данные придут в Init
		if (data === undefined) return;

		// Capture old value before overwrite (number / string / boolean / …)
		const oldValue = action.OldValue !== undefined ? action.OldValue : getFromPath<unknown>(data, action.Path);
		if (!setFromPath(data, action.Path, action.Value)) return;

		// Delta for numbers if not provided by server
		let delta = action.Delta;
		if (delta === undefined && typeIs(oldValue, "number") && typeIs(action.Value, "number")) {
			delta = action.Value - oldValue;
		}

		this.onChanged.fire(data, {
			Type: "Set",
			Path: action.Path,
			Value: action.Value,
			OldValue: oldValue,
			Delta: delta,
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
