import { RunService, TweenService } from "@rbxts/services";

type Cleanup = () => void;
type Callback = (...args: any[]) => void;

/**
 * Owns connections, tweens, tasks and other disposable resources.
 * Dispose the connector when the owning controller, player, character or UI scope ends.
 */
export class Connector {
	private active = true;
	private nextId = 0;
	private readonly cleanups = new Map<number, Cleanup>();

	get connected(): boolean {
		return this.active;
	}

	/** Register any cleanup function. The returned function releases that resource immediately. */
	add(cleanup: Cleanup): Cleanup {
		return this.register(cleanup).Release;
	}

	/** Track an existing Roblox connection. */
	own<T extends RBXScriptConnection>(connection: T): T {
		this.add(() => connection.Disconnect());
		return connection;
	}

	/** Connect a signal and automatically ignore callbacks after disposal. */
	connect<T extends Callback>(signal: RBXScriptSignal<T>, callback: T): RBXScriptConnection {
		const connection = signal.Connect((...args: Parameters<T>) => {
			if (this.active) callback(...args);
		});
		return this.own(connection);
	}

	/** Connect once and release the connection as soon as it fires. */
	once<T extends Callback>(signal: RBXScriptSignal<T>, callback: T): RBXScriptConnection {
		let forget = () => {};
		let connection: RBXScriptConnection;
		connection = signal.Connect(((...args: Parameters<T>) => {
			connection.Disconnect();
			forget();
			if (this.active) callback(...args);
		}) as T);
		const registration = this.register(() => connection.Disconnect());
		forget = registration.Forget;
		return connection;
	}

	/** Track a tween; it is cancelled and destroyed when completed or disposed. */
	tween<T extends Instance>(instance: T, info: TweenInfo, goals: Record<string, unknown>, play = true): Tween {
		const tween = TweenService.Create(instance, info, goals as never);
		let release = () => {};
		const completed = tween.Completed.Connect(() => {
			release();
		});
		release = this.add(() => {
			completed.Disconnect();
			tween.Cancel();
			tween.Destroy();
		});
		if (play && this.active) tween.Play();
		return tween;
	}

	/** Track an existing tween without changing its playback state. */
	ownTween<T extends Tween>(tween: T): T {
		let release = () => {};
		const completed = tween.Completed.Connect(() => release());
		release = this.add(() => {
			completed.Disconnect();
			tween.Cancel();
			tween.Destroy();
		});
		return tween;
	}

	/** Schedule a callback that is cancelled when this connector is disposed. */
	delay(seconds: number, callback: () => void): Cleanup {
		let release = () => {};
		const thread = task.delay(math.max(0, seconds), () => {
			release();
			if (this.active) callback();
		});
		release = this.add(() => task.cancel(thread));
		return release;
	}

	/** Start a cancellable task. Its handle is released when the callback finishes. */
	spawn(callback: () => void): Cleanup {
		let release = () => {};
		const thread = task.defer(() => {
			if (!this.active) {
				release();
				return;
			}
			const [success, message] = pcall(callback);
			release();
			if (!success) warn(`[Connector] Task failed: ${message}`);
		});
		release = this.add(() => task.cancel(thread));
		return release;
	}

	/** Run a callback repeatedly until its returned handle is released or this connector is disposed. */
	every(interval: number, callback: () => void): Cleanup {
		let running = true;
		let cancelNext: Cleanup = () => {};
		const release = this.add(() => {
			running = false;
			cancelNext();
		});
		const step = () => {
			if (!running || !this.active) {
				release();
				return;
			}
			const [success, message] = pcall(callback);
			if (!success) warn(`[Connector] Repeating task failed: ${message}`);
			if (running && this.active) cancelNext = this.delay(math.max(interval, 1 / 240), step);
			else release();
		};
		cancelNext = this.delay(0, step);
		return release;
	}

	/** Bind a render-step callback and automatically unbind it on disposal. */
	bindToRenderStep(name: string, priority: number, callback: (deltaTime: number) => void): Cleanup {
		RunService.BindToRenderStep(name, priority, (deltaTime) => {
			if (this.active) callback(deltaTime);
		});
		return this.add(() => RunService.UnbindFromRenderStep(name));
	}

	/** Own an Instance and destroy it with this scope. */
	instance<T extends Instance>(value: T): T {
		this.add(() => value.Destroy());
		return value;
	}

	/** Create a child scope that is disposed together with its parent. */
	child(): Connector {
		const child = new Connector();
		this.add(() => child.dispose());
		return child;
	}

	/** Wrap a callback so calls become no-ops after disposal. */
	guard<T extends Callback>(callback: T): T {
		return ((...args: Parameters<T>) => {
			if (this.active) callback(...args);
		}) as T;
	}

	/** Disconnect, cancel and destroy every resource owned by this connector. Safe to call more than once. */
	dispose(): void {
		if (!this.active) return;
		this.active = false;
		const cleanups = new Map(this.cleanups);
		this.cleanups.clear();
		for (const [, cleanup] of pairs(cleanups)) cleanup();
	}

	Destroy(): void {
		this.dispose();
	}

	private runCleanup(cleanup: Cleanup): void {
		const [success, message] = pcall(cleanup);
		if (!success) warn(`[Connector] Cleanup failed: ${message}`);
	}
}
