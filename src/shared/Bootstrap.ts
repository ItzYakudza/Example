// shared/Bootstrap.ts
import { Players, RunService } from "@rbxts/services";
import { DI } from "shared/DI";
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import { Signal } from "shared/utils/Signal";

export interface ServiceModule {
	/**
	 * Имя токена в DI. По умолчанию — имя ModuleScript.
	 * Другие модули пишут DependsOn: ["PlayerDataService"].
	 */
	Id?: string;

	/**
	 * Явные зависимости для порядка lifecycle-хуков.
	 * Это не автоматическая инъекция: статические зависимости импортируются напрямую,
	 * а DI.get() предназначен для случаев, когда нужен динамический поиск по Id.
	 * Неизвестный Id, дубликат или цикл приводят к ошибке при загрузке.
	 */
	DependsOn?: string[];

	/** Синхронно, без yield: здесь регистрируем сетевые обработчики и подписки. Порядок по DependsOn. */
	Init?(): void;

	/**
	 * Вызывается после Init всех модулей, у каждого модуля в своём потоке (можно yield).
	 * Порядок по DependsOn это только порядок запуска: Start зависимости мог ещё не закончиться.
	 */
	Start?(): void;

	/**
	 * Только сервер. По порядку DependsOn, можно yield (например, загрузка профиля).
	 * За время yield игрок мог выйти: после yield проверяйте, что он ещё в игре.
	 */
	PlayerAdded?(player: Player): void;

	/** Только сервер. В обратном порядке DependsOn. */
	PlayerRemoving?(player: Player): void;

	/** Освобождает ресурсы модуля при остановке Bootstrap. */
	Destroy?(): void;
}

interface ModuleEntry {
	Name: string;
	Id: string;
	Object: ServiceModule;
	LoadTime: number;
	InitTime?: number;
	StartTime?: number;
	InitFailed?: boolean;
	StartFailed?: boolean;
}

type ModuleTable = Record<string, unknown>;

let closeHandlerBound = false;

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

function callMethod(obj: ServiceModule, key: string, ...args: unknown[]): boolean {
	const value = (obj as unknown as ModuleTable)[key];
	if (!typeIs(value, "function")) return false;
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
		typeIs(t.DependsOn, "table") ||
		typeIs(t.Id, "string")
	);
}

function readId(obj: ServiceModule, fallback: string): string {
	const id = (obj as unknown as ModuleTable).Id;
	return typeIs(id, "string") ? id : fallback;
}

function readDependsOn(obj: ServiceModule): string[] {
	const raw = (obj as unknown as ModuleTable).DependsOn;
	if (!typeIs(raw, "table")) return [];
	const result: string[] = [];
	for (const [, v] of pairs(raw as unknown as object)) {
		if (typeIs(v, "string")) result.push(v);
	}
	return result;
}

/** Топологическая сортировка по DependsOn. Дубликат Id, неизвестный Id и цикл: ошибка (fail fast). */
function topoSort(entries: ModuleEntry[]): ModuleEntry[] {
	const byId = new Map<string, ModuleEntry>();
	for (const e of entries) {
		if (byId.has(e.Id)) {
			error(`[Bootstrap] Duplicate Id "${e.Id}" (${byId.get(e.Id)!.Name} and ${e.Name})`);
		}
		byId.set(e.Id, e);
	}

	const visited = new Set<string>();
	const stack = new Set<string>();
	const ordered: ModuleEntry[] = [];

	const visit = (id: string) => {
		if (visited.has(id)) return;
		if (stack.has(id)) {
			error(`[Bootstrap] Cyclic DependsOn involving "${id}"`);
			return;
		}

		const entry = byId.get(id);
		if (!entry) {
			error(`[Bootstrap] DependsOn unknown Id "${id}"`);
			return;
		}

		stack.add(id);
		for (const dep of readDependsOn(entry.Object)) {
			visit(dep);
		}
		stack.delete(id);
		visited.add(id);
		ordered.push(entry);
	};

	for (const e of entries) {
		visit(e.Id);
	}

	return ordered;
}

export const Bootstrap = {
	Debug: RunService.IsStudio(),
	_modules: [] as ModuleEntry[],
	_started: false,
	_scope: new Connector(),
	onShutdown: new Signal<[]>(),
	_shutdownStarted: false,

	load(folder: Folder) {
		if (this._started) this.stop();
		else this._scope.dispose();
		this._scope = new Connector();
		this._shutdownStarted = false;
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

			const id = readId(object, module.Name);
			modules.push({
				Name: module.Name,
				Id: id,
				Object: object,
				LoadTime: loadTime,
			});

			// Регистрируем синглтон в DI до Init
			DI.bind(id, object);
		}

		const ordered = topoSort(modules);
		this._modules = ordered;
		print(`[Bootstrap] Loaded ${ordered.size()} modules`);

		print("[Bootstrap] Init");
		for (const entry of ordered) {
			if (!hasMethod(entry.Object, "Init")) continue;

			const [success, , initTime] = runGuarded(entry.Name, "Init", () => {
				callMethod(entry.Object, "Init");
				return true;
			});
			entry.InitTime = initTime;
			entry.InitFailed = !success;

			if (this.Debug) {
				print(`[Bootstrap] Init ${entry.Id}: ${formatTime(initTime)}`);
			}
		}

		print("[Bootstrap] Start");
		for (const entry of ordered) {
			if (entry.InitFailed) {
				warn(`[Bootstrap] Skipping Start for "${entry.Name}" — Init failed`);
				continue;
			}
			if (!hasMethod(entry.Object, "Start")) continue;

			// Каждый Start в своём потоке: долгий или yield'ящий Start не блокирует остальные модули и сам Bootstrap
			this._scope.spawn(() => {
				const [success, , startTime] = runGuarded(entry.Name, "Start", () => {
					callMethod(entry.Object, "Start");
					return true;
				});
				entry.StartTime = startTime;
				entry.StartFailed = !success;

				if (this.Debug) {
					print(`[Bootstrap] Start ${entry.Id}: ${formatTime(startTime)}`);
				}
			});
		}

		this._started = true;

		if (RunService.IsServer()) {
			if (!closeHandlerBound) {
				game.BindToClose(() => this.shutdown());
				closeHandlerBound = true;
			}
			this._scope.connect(Players.PlayerAdded, (player) => this.playerAdded(player));
			this._scope.connect(Players.PlayerRemoving, (player) => this.playerRemoving(player));

			for (const player of Players.GetPlayers()) {
				this._scope.spawn(() => this.playerAdded(player));
			}
		}

		const total = (os.clock() - startTime) * 1000;
		print(`[Bootstrap] [Server] Complete in ${formatTime(total)}`);
		return total;
	},

	shutdown() {
		if (this._shutdownStarted) return;
		this._shutdownStarted = true;
		this.onShutdown.fireSync();
	},

	stop() {
		if (RunService.IsServer()) {
			this.shutdown();
			for (const player of Players.GetPlayers()) this.playerRemoving(player);
		}
		for (let i = this._modules.size() - 1; i >= 0; i--) {
			const entry = this._modules[i];
			if (!hasMethod(entry.Object, "Destroy")) continue;
			const [success] = runGuarded(entry.Name, "Destroy", () => callMethod(entry.Object, "Destroy"));
			if (!success) warn(`[Bootstrap] Destroy failed for "${entry.Name}"`);
		}
		this._scope.dispose();
		Network.shutdown();
		DI.clear();
		this._started = false;
		this._modules = [];
	},

	playerAdded(player: Player) {
		for (const entry of this._modules) {
			// Предыдущий хук мог yield'ить (загрузка профиля), а игрок за это время выйти
			if (!player.IsDescendantOf(Players)) return;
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
