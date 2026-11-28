// shared/network/Actions.ts
import { PlayerData } from "shared/data/PlayerData";
import { PlayerState } from "shared/data/PlayerState";
import { Path } from "shared/utils/Path";

export interface DataAction {
	Type: "Init" | "Set";
	Data?: PlayerData;
	Path?: Path;
	/** New value after update (number | string | boolean | …) */
	Value?: unknown;
	/** Previous value before update (filled on server and/or client apply) */
	OldValue?: unknown;
	/** Convenience for numeric increments (new - old) */
	Delta?: number;
}

export interface StateAction {
	Type: "Init" | "Set";
	State?: PlayerState;
	Path?: Path;
	Value?: unknown;
	OldValue?: unknown;
}