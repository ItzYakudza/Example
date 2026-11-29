// shared/utils/Wait.ts

/**
 * Ждёт, пока predicate не вернёт true. Возвращает false, если вышло время.
 * Может yield, поэтому не вызывать из синхронного кода (например, из Init).
 */
export function waitUntil(timeout: number, predicate: () => boolean): boolean {
	const start = os.clock();
	while (!predicate()) {
		if (os.clock() - start > timeout) return false;
		task.wait(0.03);
	}
	return true;
}
