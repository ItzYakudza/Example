// shared/network/Actions.ts
import { PlayerData } from "shared/data/PlayerData";
import { PlayerState } from "shared/data/PlayerState";
import { Path } from "shared/utils/Path";

/** Полный снимок данных: приходит в ответ на RequestDataSnapshot. */
export interface DataInit {
	Type: "Init";
	Data: PlayerData;
}

/** Изменение одного значения. */
export interface DataSet {
	Type: "Set";
	Path: Path;
	/** New value after update (number | string | boolean | …) */
	Value: unknown;
	/** Previous value before update (filled on server and/or client apply) */
	OldValue?: unknown;
	/** Convenience for numeric increments (new - old) */
	Delta?: number;
}

/** Несколько изменений одним пакетом (одна отправка вместо нескольких). Клиент применяет их по очереди. */
export interface DataBatch {
	Type: "Batch";
	Actions: DataSet[];
}

export type DataAction = DataInit | DataSet | DataBatch;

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
