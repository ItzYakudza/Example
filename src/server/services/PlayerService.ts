// server/services/PlayerService.ts
import { Players } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { PlayerDataService } from "./PlayerDataService";
import { PlayerStateService } from "./PlayerStateService";
import { ServiceModule } from "shared/Bootstrap";
import { Signal } from "shared/utils/Signal";

/** Сколько секунд сервер ждёт загрузки профиля, пока клиент ждёт снимок. */
const SNAPSHOT_WAIT = 30;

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
	/** Профиль загружен, сессия игрока готова. */
	SessionReady: Signal<[player: Player]>;
	isSessionReady(player: Player): boolean;
	getSessionReadyPlayers(): Player[];
} = {
	Id: "PlayerService",
	DependsOn: ["PlayerDataService", "PlayerStateService"],

	SessionReady: new Signal<[player: Player]>(),

	Init() {
		// Клиент подключил обработчики и просит снимок data + state.
		// Профиль грузится в PlayerAdded, поэтому ждём его здесь, а не опрашиваем с клиента.
		Network.onServerInvoke("RequestDataSnapshot", (player: Player) => {
			// Fast path: the profile and state are already ready, so do not yield.
			if (!this.isSessionReady(player)) {
				const readyEvent = new Instance("BindableEvent");
				const disconnectReady = this.SessionReady.connect((readyPlayer) => {
					if (readyPlayer === player) readyEvent.Fire();
				});
				const removingConnection = Players.PlayerRemoving.Connect((leavingPlayer) => {
					if (leavingPlayer === player) readyEvent.Fire();
				});

				// Recheck after subscribing so SessionReady cannot be missed between check and connect.
				let timeoutThread: thread | undefined;
				if (!this.isSessionReady(player) && player.IsDescendantOf(Players)) {
					timeoutThread = task.delay(SNAPSHOT_WAIT, () => readyEvent.Fire());
					readyEvent.Event.Wait();
				}

				disconnectReady();
				removingConnection.Disconnect();
				if (timeoutThread) task.cancel(timeoutThread);
				readyEvent.Destroy();
			}

			if (!player.IsDescendantOf(Players) || !this.isSessionReady(player)) return false;
			if (!PlayerDataService.getData(player) || !PlayerStateService.getState(player)) return false;

			PlayerDataService.send(player);
			PlayerStateService.send(player);
			return true;
		});
	},

	PlayerAdded(player: Player) {
		// Хуки идут по порядку DependsOn, а PlayerDataService.PlayerAdded возвращается только
		// после загрузки профиля. Нет данных значит игрока кикнули или он уже вышел.
		if (!player.IsDescendantOf(Players)) return;
		if (!PlayerDataService.getData(player)) return;
		if (sessionReady.has(player)) return;

		sessionReady.add(player);
		startPlaytimeCycle(player);
		PlayerService.SessionReady.fire(player);
	},

	PlayerRemoving(player: Player) {
		sessionReady.delete(player);

		const existingThread = playtimeThreads.get(player);
		if (existingThread) {
			task.cancel(existingThread);
			playtimeThreads.delete(player);
		}
	},

	Destroy() {
		for (const [, thread] of playtimeThreads) pcall(() => task.cancel(thread));
		playtimeThreads.clear();
		sessionReady.clear();
		this.SessionReady.clear();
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
