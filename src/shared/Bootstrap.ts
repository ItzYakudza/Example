// shared/Bootstrap.ts
import { Players, RunService } from "@rbxts/services";

export interface ServiceModule {
	/** Порядок загрузки (меньше = раньше). По умолчанию 100. */
	Priority?: number;

	/** Синхронная инициализация: хендлеры, структуры. Без yield. */
	Init?(): void;

	/** Может yield. Сессии, подписки, таймеры. */
	Start?(): void;

	/** Только сервер. Вызывается после Start для уже существующих и новых игроков. */
	PlayerAdded?(player: Player): void;

	PlayerRemoving?(player: Player): void;
}

interface ModuleEntry {
	Name: string;
	Object: ServiceModule;
	LoadTime: number;
	InitTime?: number;
	StartTime?: number;
	InitFailed?: boolean;
	StartFailed?: boolean;
}

type ModuleTable = Record<string, unknown>;

function formatTime(ms: number) {
	return ms >= 1000 ? string.format("%.2fs", ms / 1000) : string.format("%.2fms", ms);
}

function runGuarded(name: string, phase: string, fn: () => unknown): LuaTuple<[boolean, unknown, number]> {
	const start = os.clock();
	const [success, result] = pcall(fn);
	const elapsed = (os.clock() - start) * 1000;

	if (!success) {
		warn(`[Bootstrap] ${phase} failed for "${name}": ${result}`);
	}

	return $tuple(success, result, elapsed);
}

/**
 * Достаёт метод и вызывает его с правильным self.
 * roblox-ts компилирует method-syntax в function(self, ...),
 * поэтому нельзя вызывать «голую» функцию без объекта.
 */
function callMethod(obj: ServiceModule, key: string, ...args: unknown[]): boolean {
	const value = (obj as unknown as ModuleTable)[key];
	if (!typeIs(value, "function")) return false;

	// Явно передаём obj как self (первый аргумент Lua-метода)
	(value as (...a: unknown[]) => void)(obj, ...args);
	return true;
}

function hasMethod(obj: ServiceModule, key: string): boolean {
	return typeIs((obj as unknown as ModuleTable)[key], "function");
}

function hasLifecycle(obj: unknown): boolean {
	if (!typeIs(obj, "table")) return false;
	const t = obj as ModuleTable;
	return (
		typeIs(t.Init, "function") ||
		typeIs(t.Start, "function") ||
		typeIs(t.PlayerAdded, "function") ||
		typeIs(t.Priority, "number")
	);
}

function getPriority(obj: ServiceModule): number {
	const p = (obj as unknown as ModuleTable).Priority;
	return typeIs(p, "number") ? p : 100;
}

export const Bootstrap = {
	Debug: false,
	_modules: [] as ModuleEntry[],
	_started: false,

	load(folder: Folder) {
		const startTime = os.clock();
		print("[Bootstrap] Loading:", folder.GetFullName());

		const modules: ModuleEntry[] = [];

		for (const module of folder.GetDescendants()) {
			if (!module.IsA("ModuleScript")) continue;

			const [success, raw, loadTime] = runGuarded(module.Name, "Load", () => {
				return require(module) as unknown;
			});

			if (!success || typeOf(raw) !== "table") continue;

			let object = raw as ServiceModule;
			const asRecord = raw as ModuleTable;

			if (!hasLifecycle(object)) {
				const byName = asRecord[module.Name];
				if (typeIs(byName, "table") && hasLifecycle(byName)) {
					object = byName as ServiceModule;
				} else {
					for (const [_, value] of pairs(asRecord)) {
						if (typeIs(value, "table") && hasLifecycle(value)) {
							object = value as ServiceModule;
							break;
						}
					}
				}
			}

			modules.push({
				Name: module.Name,
				Object: object,
				LoadTime: loadTime,
			});
		}

		modules.sort((a, b) => getPriority(a.Object) < getPriority(b.Object));

		this._modules = modules;
		print(`[Bootstrap] Loaded ${modules.size()} modules`);

		print("[Bootstrap] Init");
		for (const entry of modules) {
			if (!hasMethod(entry.Object, "Init")) continue;

			const [success, , initTime] = runGuarded(entry.Name, "Init", () => {
				callMethod(entry.Object, "Init");
				return true;
			});
			entry.InitTime = initTime;
			entry.InitFailed = !success;

			if (this.Debug) {
				print(`[Bootstrap] Init ${entry.Name}: ${formatTime(initTime)}`);
			}
		}

		print("[Bootstrap] Start");
		for (const entry of modules) {
			if (entry.InitFailed) {
				warn(`[Bootstrap] Skipping Start for "${entry.Name}" — Init failed`);
				continue;
			}
			if (!hasMethod(entry.Object, "Start")) continue;

			const [success, , startTime] = runGuarded(entry.Name, "Start", () => {
				callMethod(entry.Object, "Start");
				return true;
			});
			entry.StartTime = startTime;
			entry.StartFailed = !success;

			if (this.Debug) {
				print(`[Bootstrap] Start ${entry.Name}: ${formatTime(startTime)}`);
			}
		}

		this._started = true;

		if (RunService.IsServer()) {
			Players.PlayerAdded.Connect((player) => this.playerAdded(player));
			Players.PlayerRemoving.Connect((player) => this.playerRemoving(player));

			for (const player of Players.GetPlayers()) {
				task.spawn(() => this.playerAdded(player));
			}
		}

		const total = (os.clock() - startTime) * 1000;
		print(`[Bootstrap] Complete in ${formatTime(total)}`);

		if (this.Debug) {
			const sorted = [...modules].sort((a, b) => {
				const aTotal = (a.LoadTime ?? 0) + (a.InitTime ?? 0) + (a.StartTime ?? 0);
				const bTotal = (b.LoadTime ?? 0) + (b.InitTime ?? 0) + (b.StartTime ?? 0);
				return aTotal > bTotal;
			});

			for (let i = 0; i < math.min(5, sorted.size()); i++) {
				const e = sorted[i];
				const load = e.LoadTime ?? 0;
				const init = e.InitTime ?? 0;
				const start = e.StartTime ?? 0;
				print(
					`#${i + 1} ${e.Name} | Load: ${formatTime(load)} | Init: ${formatTime(init)} | Start: ${formatTime(start)} | Total: ${formatTime(load + init + start)}`,
				);
			}
		}

		return total;
	},

	playerAdded(player: Player) {
		for (const entry of this._modules) {
			if (entry.InitFailed || entry.StartFailed) continue;
			if (!hasMethod(entry.Object, "PlayerAdded")) continue;

			const [ok, err] = pcall(() => callMethod(entry.Object, "PlayerAdded", player));
			if (!ok) {
				warn(`[Bootstrap] PlayerAdded failed for "${entry.Name}": ${err}`);
			}
		}
	},

	playerRemoving(player: Player) {
		for (let i = this._modules.size() - 1; i >= 0; i--) {
			const entry = this._modules[i];
			if (!hasMethod(entry.Object, "PlayerRemoving")) continue;

			const [ok, err] = pcall(() => callMethod(entry.Object, "PlayerRemoving", player));
			if (!ok) {
				warn(`[Bootstrap] PlayerRemoving failed for "${entry.Name}": ${err}`);
			}
		}
	},
};
