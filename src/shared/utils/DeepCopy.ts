// shared/utils/DeepCopy.ts
export function deepCopy<T>(value: T): T {
	if (typeOf(value) !== "table") {
		return value;
	}

	const result = {} as Record<string | number, unknown>;

	for (const [k, v] of pairs(value as object)) {
		result[k as string | number] = deepCopy(v);
	}

	return result as T;
}