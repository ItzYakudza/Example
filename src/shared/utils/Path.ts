// shared/utils/Path.ts
export type Path = (string | number)[];
type TableRecord = Record<string | number, unknown>;

export function getFromPath<T>(root: unknown, path: Path): T | undefined {
	let current: unknown = root;

	for (const key of path) {
		if (!typeIs(current, "table")) {
			return undefined;
		}
		current = (current as TableRecord)[key];
	}

	return current as T;
}

export function setFromPath(root: unknown, path: Path, value: unknown): boolean {
	if (path.size() === 0 || !typeIs(root, "table")) {
		return false;
	}

	let current = root as TableRecord;

	for (let i = 0; i < path.size() - 1; i++) {
		const key = path[i];
		const nextNode = current[key];

		if (!typeIs(nextNode, "table")) {
			return false;
		}
		current = nextNode as TableRecord;
	}

	const lastKey = path[path.size() - 1];
	current[lastKey] = value;
	return true;
}

/** Берёт все элементы кроме последнего */
export function pathParent(path: Path): Path {
	const result: Path = [];
	for (let i = 0; i < path.size() - 1; i++) {
		result.push(path[i]);
	}
	return result;
}

/** Последний ключ пути */
export function pathKey(path: Path): string | number {
	return path[path.size() - 1];
}


/** Applies a path update and returns the value that was present before the write. */
export function applyPathUpdate(
	root: unknown,
	path: Path,
	value: unknown,
	previousValue?: unknown,
): { Applied: boolean; OldValue: unknown } {
	if (root === undefined) return { Applied: false, OldValue: undefined };

	const oldValue = previousValue !== undefined ? previousValue : getFromPath<unknown>(root, path);
	return {
		Applied: setFromPath(root, path, value),
		OldValue: oldValue,
	};
}
