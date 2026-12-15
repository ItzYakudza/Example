// shared/utils/Signal.ts

type Listener<A extends unknown[]> = (...args: A) => void;

/**
 * A typed signal with cancellable asynchronous listeners.
 * Disconnecting a listener also cancels its pending and running callbacks.
 */
export class Signal<A extends unknown[] = []> {
	private readonly listeners = new Set<Listener<A>>();
	private readonly running = new Map<Listener<A>, Set<thread>>();

	/** Returns an idempotent disposer for this listener. */
	connect(listener: Listener<A>): () => void {
		this.listeners.add(listener);
		let connected = true;

		return () => {
			if (!connected) return;
			connected = false;
			this.listeners.delete(listener);
			const threads = this.running.get(listener);
			if (threads) {
				for (const thread of threads) pcall(() => task.cancel(thread));
				threads.clear();
				this.running.delete(listener);
			}
		};
	}

	/** Cancel all listeners and any callbacks they have already scheduled. */
	clear() {
		for (const [, threads] of this.running) {
			for (const thread of threads) pcall(() => task.cancel(thread));
			threads.clear();
		}
		this.running.clear();
		this.listeners.clear();
	}

	fire(...args: A) {
		for (const listener of [...this.listeners]) {
			if (!this.listeners.has(listener)) continue;
			let callbackThread: thread;
			callbackThread = task.defer(() => {
				if (!this.listeners.has(listener)) {
					const current = this.running.get(listener);
					current?.delete(callbackThread);
					if (current && current.size() === 0) this.running.delete(listener);
					return;
				}

				const [success, message] = pcall(listener, ...args);
				const current = this.running.get(listener);
				current?.delete(callbackThread);
				if (current && current.size() === 0) this.running.delete(listener);
				if (!success) warn(`[Signal] Listener failed: ${message}`);
			});

			let threads = this.running.get(listener);
			if (!threads) {
				threads = new Set<thread>();
				this.running.set(listener, threads);
			}
			threads.add(callbackThread);
		}
	}
}
