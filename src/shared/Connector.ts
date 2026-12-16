import { RunService, TweenService } from "@rbxts/services";

type Cleanup = () => void;
type Callback = (...args: never[]) => void;

/** Cancels queued or yielded tasks, but never a callback currently executing. */
function cancelThread(thread: thread): void {
	if (coroutine.status(thread) !== "suspended") return;
	pcall(() => task.cancel(thread));
}

/**
 * Owns connections, tweens, tasks and other disposable resources.
 * Create one connector per lifetime: controller, UI, player, character or temporary action.
 */
export class Connector {
	private active = true;
	private nextId = 0;
	private readonly cleanups = new Map<number, Cleanup>();

	isConnected(): boolean {
		return this.active;
	}

	private register(cleanup: Cleanup): { Release: Cleanup; Forget: Cleanup } {
		if (!this.active) {
			this.runCleanup(cleanup);
			return { Release: () => {}, Forget: () => {} };
		}

		const id = ++this.nextId;
		let registered = true;
		const forget = () => {
			if (!registered) return;
			registered = false;
			this.cleanups.delete(id);
		};
		const release = () => {
			if (!registered) return;
			forget();
			this.runCleanup(cleanup);
		};
		this.cleanups.set(id, release);
		return { Release: release, Forget: forget };
	}

	/** Register any cleanup function. The returned function immediately runs that cleanup. */
	add(cleanup: Cleanup): Cleanup {
		return this.register(cleanup).Release;
	}

	/** Track an existing Roblox connection. */
	own<T extends RBXScriptConnection>(connection: T): T {
		this.add(() => connection.Disconnect());
		return connection;
	}

	/** Connect a Roblox signal, ignore callbacks after disposal, and return a disposer. */
	connect<T extends Callback>(signal: RBXScriptSignal<T>, callback: T): Cleanup {
		const guarded = ((...args: Parameters<T>) => {
			if (this.active) callback(...args);
		}) as T;
		const connection = signal.Connect(guarded);
		return this.add(() => connection.Disconnect());
	}

	/** Connect once and return a disposer; the listener removes itself after firing. */
	once<T extends Callback>(signal: RBXScriptSignal<T>, callback: T): Cleanup {
		let forget = () => {};
		let connection: RBXScriptConnection;
		connection = signal.Connect(((...args: Parameters<T>) => {
			connection.Disconnect();
			forget();
			if (this.active) callback(...args);
		}) as T);
		const registration = this.register(() => connection.Disconnect());
		forget = registration.Forget;
		return registration.Release;
	}

	/** Create and own a tween. It is destroyed after completion or when this scope is disposed. */
	tween<T extends Instance>(instance: T, info: TweenInfo, goals: Record<string, unknown>, play = true, onCompleted?: (state: Enum.PlaybackState) => void): Tween {
		const tween = TweenService.Create(instance, info, goals as never);
		let forget = () => {};
		let completed: RBXScriptConnection;
		let destroying: RBXScriptConnection;
		completed = tween.Completed.Connect((state) => {
			completed.Disconnect();
			destroying.Disconnect();
			tween.Destroy();
			forget();
			onCompleted?.(state);
		});
		destroying = tween.Destroying.Connect(() => {
			completed.Disconnect();
			destroying.Disconnect();
			forget();
		});
		const registration = this.register(() => {
			completed.Disconnect();
			destroying.Disconnect();
			tween.Cancel();
			tween.Destroy();
		});
		forget = registration.Forget;
		if (play && this.active) tween.Play();
		return tween;
	}

	/** Track an existing tween without changing its playback state. */
	ownTween<T extends Tween>(tween: T): T {
		let forget = () => {};
		let completed: RBXScriptConnection;
		let destroying: RBXScriptConnection;
		completed = tween.Completed.Connect(() => {
			completed.Disconnect();
			destroying.Disconnect();
			tween.Destroy();
			forget();
		});
		destroying = tween.Destroying.Connect(() => {
			completed.Disconnect();
			destroying.Disconnect();
			forget();
		});
		const registration = this.register(() => {
			completed.Disconnect();
			destroying.Disconnect();
			tween.Cancel();
			tween.Destroy();
		});
		forget = registration.Forget;
		return tween;
	}

	/** Schedule a callback that is cancelled when this scope is disposed. */
	delay(seconds: number, callback: () => void): Cleanup {
		let forget = () => {};
		const thread = task.delay(math.max(0, seconds), () => {
			if (this.active) {
				const [success, message] = pcall(callback);
				if (!success) warn(`[Connector] Delayed task failed: ${message}`);
			}
			forget();
		});
		const registration = this.register(() => cancelThread(thread));
		forget = registration.Forget;
		return registration.Release;
	}

	/** Start a cancellable task. Its handle is released when the callback finishes. */
	spawn(callback: () => void): Cleanup {
		let forget = () => {};
		const thread = task.defer(() => {
			if (!this.active) {
				forget();
				return;
			}
			const [success, message] = pcall(callback);
			forget();
			if (!success) warn(`[Connector] Task failed: ${message}`);
		});
		const registration = this.register(() => cancelThread(thread));
		forget = registration.Forget;
		return registration.Release;
	}

	/** Run a callback repeatedly until its returned handle is released or this scope is disposed. */
	every(interval: number, callback: () => void): Cleanup {
		let running = true;
		let cancelNext: Cleanup = () => {};
		const registration = this.register(() => {
			running = false;
			cancelNext();
		});
		const step = () => {
			if (!running || !this.active) {
				registration.Forget();
				return;
			}
			const [success, message] = pcall(callback);
			if (!success) warn(`[Connector] Repeating task failed: ${message}`);
			if (running && this.active) cancelNext = this.delay(math.max(interval, 1 / 240), step);
			else registration.Forget();
		};
		cancelNext = this.delay(math.max(interval, 1 / 240), step);
		return registration.Release;
	}

	/** Bind a render-step callback and automatically unbind it on disposal. */
	bindToRenderStep(name: string, priority: number, callback: (deltaTime: number) => void): Cleanup {
		RunService.BindToRenderStep(name, priority, (deltaTime) => {
			if (this.active) callback(deltaTime);
		});
		return this.add(() => RunService.UnbindFromRenderStep(name));
	}

	/** Own an Instance and remove it from this scope if it is destroyed manually. */
	instance<T extends Instance>(value: T): T {
		let forget = () => {};
		let destroying: RBXScriptConnection;
		destroying = value.Destroying.Connect(() => {
			destroying.Disconnect();
			forget();
		});
		const registration = this.register(() => {
			destroying.Disconnect();
			value.Destroy();
		});
		forget = registration.Forget;
		return value;
	}

	/** Create a child scope that is disposed together with its parent. */
	child(): Connector {
		const child = new Connector();
		let detach = () => {};
		detach = this.add(() => child.dispose());
		child.add(() => detach());
		return child;
	}

	/** Wrap a callback so calls become no-ops after disposal. */
	guard<T extends Callback>(callback: T): T {
		return ((...args: Parameters<T>) => {
			if (this.active) callback(...args);
		}) as T;
	}

	/** Disconnect, cancel and destroy all owned resources. Safe to call more than once. */
	dispose(): void {
		if (!this.active) return;
		this.active = false;
		const cleanups: Cleanup[] = [];
		for (const [, cleanup] of this.cleanups) cleanups.push(cleanup);
		this.cleanups.clear();
		for (const cleanup of cleanups) cleanup();
	}

	Destroy(): void {
		this.dispose();
	}

	private runCleanup(cleanup: Cleanup): void {
		const [success, message] = pcall(cleanup);
		if (!success) warn(`[Connector] Cleanup failed: ${message}`);
	}
}
