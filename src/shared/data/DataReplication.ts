import { DataSet } from "shared/network/Actions";
import { getFromPath, setFromPath, Path } from "shared/utils/Path";

export function createDataSet(path: Path, value: unknown, oldValue: unknown, delta?: number): DataSet {
 const action: DataSet = { Type: "Set", Path: path, Value: value, OldValue: oldValue };
 if (delta !== undefined) action.Delta = delta;
 else if (typeIs(oldValue, "number") && typeIs(value, "number")) action.Delta = value - oldValue;
 return action;
}

export function applyDataSet(root: unknown, action: DataSet): { Applied: boolean; OldValue: unknown; Delta?: number } {
 if (root === undefined) return { Applied: false, OldValue: undefined };
 const oldValue = action.OldValue !== undefined ? action.OldValue : getFromPath<unknown>(root, action.Path);
 if (!setFromPath(root, action.Path, action.Value)) return { Applied: false, OldValue: oldValue };
 const delta = action.Delta !== undefined ? action.Delta : typeIs(oldValue, "number") && typeIs(action.Value, "number") ? action.Value - oldValue : undefined;
 return { Applied: true, OldValue: oldValue, Delta: delta };
}
