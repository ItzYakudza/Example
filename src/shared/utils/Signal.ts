// shared/utils/Signal.ts

/**
 * Простой типизированный сигнал вместо BindableEvent.
 * Не копирует аргументы (BindableEvent глубоко копирует таблицы при каждом Fire)
 * и вызывает слушателей через task.spawn: ошибка одного не ломает остальных.
 */
export class Signal<A extends unknown[] = []> {
	private readonly listeners = new Set<(...args: A) => void>();

	/** Возвращает функцию отписки. */
	connect(listener: (...args: A) => void): () => void {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}

	clear() {
		this.listeners.clear();
	}

	fire(...args: A) {
		for (const listener of [...this.listeners]) {
			task.spawn(listener, ...args);
		}
	}
}
