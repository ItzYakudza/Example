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

	/**
	 * Wait for the next matching signal.
	 * Returns undefined when the timeout expires or shouldWait becomes false.
	 * The condition is checked after subscribing to avoid missing a signal between
	 * the caller's initial check and this listener being registered.
	 */
	Wait(
		timeout?: number,
		predicate?: (...args: A) => boolean,
		shouldWait?: () => boolean,
	): A | undefined {
		const waitingThread = coroutine.running();
		let settled = false;
		let result: A | undefined;
		let disconnect: (() => void) | undefined;
		let timeoutThread: thread | undefined;

		const finish = (args?: A) => {
			if (settled) return;
			settled = true;
			result = args;
			if (disconnect) task.defer(disconnect);
			if (timeoutThread) {
				pcall(() => task.cancel(timeoutThread!));
				timeoutThread = undefined;
			}
			task.spawn(waitingThread);
		};

		disconnect = this.connect((...args: A) => {
			if (predicate && !predicate(...args)) return;
			finish(args);
		});

		if (shouldWait && !shouldWait()) {
			disconnect();
			return undefined;
		}

		if (timeout !== undefined) {
			timeoutThread = task.delay(math.max(timeout, 0), () => {
				timeoutThread = undefined;
				finish();
			});
		}

		if (!settled) {
			coroutine.yield();
			return result;
		}

		return result;
	}

	/** Invoke listeners sequentially and wait for each one to finish. Intended for ordered shutdown hooks. */
	fireSync(...args: A) {
		for (const listener of [...this.listeners]) {
			if (!this.listeners.has(listener)) continue;
			const [success, message] = pcall(listener, ...args);
			if (!success) warn(`[Signal] Synchronous listener failed: ${message}`);
		}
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
