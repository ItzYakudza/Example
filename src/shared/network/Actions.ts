// shared/network/Actions.ts
import { PlayerData } from "shared/data/PlayerData";
import { PlayerState } from "shared/data/PlayerState";
import { Path } from "shared/utils/Path";

export interface DataAction {
	Type: "Init" | "Set";
	Data?: PlayerData;
	Path?: Path;
	Value?: unknown;
	Delta?: number;
}

export interface StateAction {
	Type: "Init" | "Set";
	State?: PlayerState;
	Path?: Path;
	Value?: unknown;
}