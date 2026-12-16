// server/services/PlayerService.ts
import { Players } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { PlayerDataService } from "./PlayerDataService";
import { PlayerStateService } from "./PlayerStateService";
import { ServiceModule } from "shared/Bootstrap";
import { Signal } from "shared/utils/Signal";
import { Connector } from "shared/Connector";

/** Сколько секунд сервер ждёт загрузки профиля, пока клиент ждёт снимок. */
const SNAPSHOT_WAIT = 30;

const sessionReady = new Set<Player>();
let lifecycle = new Connector();
const playtimeScopes = new Map<Player, Connector>();

function startPlaytimeCycle(player: Player) {
	if (playtimeScopes.has(player)) return;

	const scope = lifecycle.child();
	playtimeScopes.set(player, scope);
	scope.every(1, () => {
		if (!player.IsDescendantOf(Players)) {
			scope.dispose();
			if (playtimeScopes.get(player) === scope) playtimeScopes.delete(player);
			return;
		}
		PlayerDataService.increment(player, ["Playtime"], 1);
	});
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
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		// Клиент подключил обработчики и просит снимок data + state.
		// Профиль грузится в PlayerAdded, поэтому ждём его здесь, а не опрашиваем с клиента.
		Network.onServerInvoke("RequestDataSnapshot", (player: Player) => {
			// Fast path: the profile and state are already ready, so do not yield.
			if (!this.isSessionReady(player)) {
				// Wait subscribes first, then checks the condition to avoid missing SessionReady.
				this.SessionReady.Wait(
					SNAPSHOT_WAIT,
					(readyPlayer) => readyPlayer === player,
					() => !this.isSessionReady(player) && player.IsDescendantOf(Players),
				);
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

		playtimeScopes.get(player)?.dispose();
		playtimeScopes.delete(player);
	},

	Destroy() {
		lifecycle.dispose();
		lifecycle = new Connector();
		playtimeScopes.clear();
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
