// shared/network/Actions.ts
import type { PlayerData } from "shared/data/PlayerData";
import type { PlayerState } from "shared/data/PlayerState";
import type { Path } from "shared/utils/Path";

/** Full initial snapshot, sent once when the client joins. */
export interface DataInit {
	Type: "Init";
	Data: PlayerData;
}

/** Scalar/object property update. Array values are sent through DataArrayPatch instead. */
export interface DataSet {
	Type: "Set";
	Path: Path;
	Value: unknown;
	OldValue?: unknown;
	Delta?: number;
}

export interface DataArrayInsert {
	Type: "Insert";
	Index: number;
	Value: unknown;
}

export interface DataArrayRemove {
	Type: "Remove";
	Id?: string;
	Index?: number;
}

export interface DataArrayMove {
	Type: "Move";
	Id: string;
	Index: number;
}

export interface DataArrayUpdate {
	Type: "Update";
	Id: string;
	Values: Record<string, unknown>;
	Removed: string[];
}

export interface DataArraySet {
	Type: "Set";
	Index: number;
	Value: unknown;
}

export type DataArrayChange = DataArrayInsert | DataArrayRemove | DataArrayMove | DataArrayUpdate | DataArraySet;

/** Only the changed array entries are sent; the existing client array is patched in place. */
export interface DataArrayPatch {
	Type: "ArrayPatch";
	Path: Path;
	Changes: DataArrayChange[];
}

export type DataMutation = DataSet | DataArrayPatch;

/** Several mutations in one network message. */
export interface DataBatch {
	Type: "Batch";
	Actions: DataMutation[];
}

export type DataAction = DataInit | DataMutation | DataBatch;

export interface StateInit {
	Type: "Init";
	State: PlayerState;
}

export interface StateSet {
	Type: "Set";
	Path: Path;
	Value: unknown;
	OldValue?: unknown;
}

export type StateAction = StateInit | StateSet;
