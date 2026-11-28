// shared/Bootstrap.ts
import { RunService } from "@rbxts/services";

interface ModuleEntry {
	Name: string;
	Object: {
		Init?: () => void;
		Start?: () => void;
		PlayerRemoving?: (player: Player) => void;
	};
	LoadTime: number;
	InitTime?: number;
	StartTime?: number;
	InitFailed?: boolean;
	StartFailed?: boolean;
}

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

export const Bootstrap = {
	Debug: false,
	_modules: [] as ModuleEntry[],

	load(folder: Folder) {
		const startTime = os.clock();
		print("[Bootstrap] Loading:", folder.GetFullName());

		const modules: ModuleEntry[] = [];

		for (const module of folder.GetDescendants()) {
			if (!module.IsA("ModuleScript")) continue;

			const [success, object, loadTime] = runGuarded(module.Name, "Load", () => {
				return require(module) as ModuleEntry["Object"];
			});

			if (!success || typeOf(object) !== "table") continue;

			modules.push({
				Name: module.Name,
				Object: object as ModuleEntry["Object"],
				LoadTime: loadTime,
			});
		}

		this._modules = modules;
		print(`[Bootstrap] Loaded ${modules.size()} modules`);

		// Init phase
		print("[Bootstrap] Init");
		for (const entry of modules) {
			if (entry.Object.Init) {
				const [success, , initTime] = runGuarded(entry.Name, "Init", () => {
					entry.Object.Init!();
					return true;
				});
				entry.InitTime = initTime;
				entry.InitFailed = !success;

				if (this.Debug) {
					print(`[Bootstrap] Init ${entry.Name}: ${formatTime(initTime)}`);
				}
			}
		}

		// Start phase
		print("[Bootstrap] Start");
		for (const entry of modules) {
			if (entry.InitFailed) {
				warn(`[Bootstrap] Skipping Start for "${entry.Name}" — Init failed`);
				continue;
			}

			if (entry.Object.Start) {
				const [success, , startTime] = runGuarded(entry.Name, "Start", () => {
					entry.Object.Start!();
					return true;
				});
				entry.StartTime = startTime;
				entry.StartFailed = !success;

				if (this.Debug) {
					print(`[Bootstrap] Start ${entry.Name}: ${formatTime(startTime)}`);
				}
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

	playerRemoving(player: Player) {
		for (const entry of this._modules) {
			if (entry.Object.PlayerRemoving) {
				entry.Object.PlayerRemoving(player);
			}
		}
	},
};

if (RunService.IsServer()) {
	game.GetService("Players").PlayerRemoving.Connect((player) => {
		Bootstrap.playerRemoving(player);
	});
}