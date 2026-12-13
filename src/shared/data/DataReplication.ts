import { DataArrayChange, DataArrayPatch, DataSet } from "shared/network/Actions";
import { getFromPath, setFromPath, Path } from "shared/utils/Path";

export function createDataSet(path: Path, value: unknown, oldValue: unknown, delta?: number): DataSet {
	const action: DataSet = { Type: "Set", Path: path, Value: value, OldValue: oldValue };
	if (delta !== undefined) action.Delta = delta;
	else if (typeIs(oldValue, "number") && typeIs(value, "number")) action.Delta = value - oldValue;
	return action;
}

function recordId(value: defined): string | undefined {
	if (!typeIs(value, "table")) return undefined;
	const id = (value as Record<string, unknown>).Id;
	return typeIs(id, "string") ? id : undefined;
}

function insertAt<T extends defined>(array: T[], index: number, value: T) {
	const target = math.clamp(math.floor(index), 0, array.size());
	array.push(value);
	for (let cursor = array.size() - 1; cursor > target; cursor--) array[cursor] = array[cursor - 1];
	array[target] = value;
}

function changedFields(before: Record<string, unknown>, after: Record<string, unknown>): { Values: Record<string, unknown>; Removed: string[] } {
	const values: Record<string, unknown> = {};
	const removed: string[] = [];
	for (const [key, value] of pairs(after)) {
		if (before[key as string] !== value) values[key as string] = value;
	}
	for (const [key] of pairs(before)) {
		if (after[key as string] === undefined) removed.push(key as string);
	}
	return { Values: values, Removed: removed };
}

/**
 * Builds a compact patch. Records with stable Ids use insert/remove/move and changed-field
 * operations; other arrays use per-index replacement and tail insert/remove operations.
 */
export function createDataArrayPatch(path: Path, before: defined[], after: defined[]): DataArrayPatch {
	const changes: DataArrayChange[] = [];
	const hasStableIds = (items: defined[]) => items.every(item => recordId(item) !== undefined);
	const keyed = hasStableIds(before) && hasStableIds(after) && (before.size() > 0 || after.size() > 0);

	if (keyed) {
		const working: defined[] = [];
		for (const item of before) working.push(item);
		const wanted = new Set<string>();
		for (const item of after) wanted.add(recordId(item)!);

		for (let index = working.size() - 1; index >= 0; index--) {
			const id = recordId(working[index])!;
			if (wanted.has(id)) continue;
			changes.push({ Type: "Remove", Id: id });
			working.remove(index);
		}

		for (let target = 0; target < after.size(); target++) {
			const nextRecord = after[target] as Record<string, unknown>;
			const id = recordId(nextRecord)!;
			let current = -1;
			for (let index = target; index < working.size(); index++) {
				if (recordId(working[index]) === id) { current = index; break; }
			}

			if (current < 0) {
				changes.push({ Type: "Insert", Index: target, Value: nextRecord });
				insertAt(working, target, nextRecord);
				continue;
			}

			if (current !== target) {
				changes.push({ Type: "Move", Id: id, Index: target });
				const item = working[current];
				working.remove(current);
				insertAt(working, target, item);
			}

			const previous = working[target] as Record<string, unknown>;
			const fields = changedFields(previous, nextRecord);
			let hasValues = false;
			for (const _ of pairs(fields.Values)) { hasValues = true; break; }
			if (hasValues || fields.Removed.size() > 0) {
				changes.push({ Type: "Update", Id: id, Values: fields.Values, Removed: fields.Removed });
			}
			working[target] = nextRecord;
		}
	} else {
		const common = math.min(before.size(), after.size());
		for (let index = 0; index < common; index++) {
			if (before[index] !== after[index]) changes.push({ Type: "Set", Index: index, Value: after[index] });
		}
		for (let index = before.size() - 1; index >= after.size(); index--) {
			changes.push({ Type: "Remove", Index: index });
		}
		for (let index = before.size(); index < after.size(); index++) {
			changes.push({ Type: "Insert", Index: index, Value: after[index] });
		}
	}

	return { Type: "ArrayPatch", Path: path, Changes: changes };
}

export function applyDataArrayPatch(root: unknown, action: DataArrayPatch): boolean {
	const array = getFromPath<defined[]>(root, action.Path);
	if (!array) return false;

	for (const change of action.Changes) {
		switch (change.Type) {
			case "Insert":
				insertAt(array, change.Index, change.Value as defined);
				break;
			case "Remove": {
				const index = change.Id !== undefined
					? array.findIndex(item => recordId(item) === change.Id)
					: change.Index ?? -1;
				if (index >= 0 && index < array.size()) array.remove(index);
				break;
			}
			case "Move": {
				const from = array.findIndex(item => recordId(item) === change.Id);
				if (from < 0) break;
				const item = array[from];
				array.remove(from);
				insertAt(array, change.Index, item);
				break;
			}
			case "Update": {
				const index = array.findIndex(item => recordId(item) === change.Id);
				if (index < 0 || !typeIs(array[index], "table")) break;
				const previous = array[index] as Record<string, unknown>;
				const removed = new Set<string>();
				for (const key of change.Removed) removed.add(key);
				const updated: Record<string, unknown> = {};
				for (const [key, value] of pairs(previous)) {
					if (!removed.has(key as string)) updated[key as string] = value;
				}
				for (const [key, value] of pairs(change.Values)) updated[key as string] = value;
				// Replace only this record so per-pet Vide sources can observe the change.
				array[index] = updated;
				break;
			}
			case "Set":
				if (change.Index >= 0 && change.Index < array.size()) array[change.Index] = change.Value as defined;
				break;
		}
	}
	return true;
}

export function applyDataSet(root: unknown, action: DataSet): { Applied: boolean; OldValue: unknown; Delta?: number } {
	if (root === undefined) return { Applied: false, OldValue: undefined };
	const oldValue = action.OldValue !== undefined ? action.OldValue : getFromPath<unknown>(root, action.Path);
	if (!setFromPath(root, action.Path, action.Value)) return { Applied: false, OldValue: oldValue };
	const delta = action.Delta !== undefined ? action.Delta : typeIs(oldValue, "number") && typeIs(action.Value, "number") ? action.Value - oldValue : undefined;
	return { Applied: true, OldValue: oldValue, Delta: delta };
}
