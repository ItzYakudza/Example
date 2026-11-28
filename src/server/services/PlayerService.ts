// server/services/PlayerService.ts
import { Players } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { PlayerDataService } from "./PlayerDataService";
import { PlayerStateService } from "./PlayerStateService";
import { ServiceModule } from "shared/Bootstrap";

const sessionReady = new Set<Player>();
const playtimeThreads = new Map<Player, thread>();

function startPlaytimeCycle(player: Player) {
	if (playtimeThreads.has(player)) return;

	const thread = task.spawn(() => {
		while (player.IsDescendantOf(Players)) {
			task.wait(1);
			PlayerDataService.increment(player, ["Playtime"], 1);
		}
	});

	playtimeThreads.set(player, thread);
}

/**
 * Оркестратор игрока.
 * Сессия (profile + state) создаётся в PlayerDataService / PlayerStateService
 * через Bootstrap.PlayerAdded (DependsOn).
 * Здесь — playtime, SessionReady и обработка RequestDataSnapshot.
 */
export const PlayerService: ServiceModule & {
	SessionReady: BindableEvent;
	isSessionReady(player: Player): boolean;
	getSessionReadyPlayers(): Player[];
} = {
	Id: "PlayerService",
	DependsOn: ["PlayerDataService", "PlayerStateService"],

	SessionReady: new Instance("BindableEvent"),

	Init() {
		// Клиент готов принимать обновления → просим снимок data + state
		Network.onServerInvoke("RequestDataSnapshot", (player: Player) => {
			const data = PlayerDataService.getData(player);
			if (!data) return false;

			PlayerDataService.send(player);
			PlayerStateService.send(player);
			return true;
		});
	},

	Start() {
		// PlayerAdded/Removing приходят из Bootstrap
	},

	PlayerAdded(player: Player) {
		// Profile и State уже созданы (DependsOn: Data + State).
		// StartSessionAsync yield'ит — ждём появления данных.
		task.spawn(() => {
			const deadline = os.clock() + 30;
			while (!PlayerDataService.getData(player) && player.IsDescendantOf(Players)) {
				if (os.clock() > deadline) {
					warn(`[PlayerService] Timeout waiting for profile: ${player.Name}`);
					return;
				}
				task.wait(0.05);
			}

			if (!player.IsDescendantOf(Players)) return;
			if (sessionReady.has(player)) return;

			sessionReady.add(player);
			startPlaytimeCycle(player);
			PlayerService.SessionReady.Fire(player);
		});
	},

	PlayerRemoving(player: Player) {
		sessionReady.delete(player);

		const existingThread = playtimeThreads.get(player);
		if (existingThread) {
			task.cancel(existingThread);
			playtimeThreads.delete(player);
		}
	},

	isSessionReady(player: Player): boolean {
		return sessionReady.has(player);
	},

	getSessionReadyPlayers(): Player[] {
		const result: Player[] = [];
		for (const player of sessionReady) {
			result.push(player);
		}
		return result;
	},
};
