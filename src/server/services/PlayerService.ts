import { Players } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { PlayerDataService } from "./PlayerDataService";
import { PlayerStateService } from "./PlayerStateService";

const readyPlayers = new Set<Player>();
const playtimeThreads = new Map<Player, thread>();

export const PlayerService = {
	PlayerReady: new Instance("BindableEvent"),

	start() {
		Network.onServer("ClientReady", (player: Player) => {
			this.clientReady(player);
		});

		Players.PlayerRemoving.Connect((player: Player) => {
			this.playerRemoving(player);
		});
	},

	add(player: Player) {
		const profile = PlayerDataService.createProfile(player);
		if (!profile) return;

		PlayerStateService.create(player);
		this.startPlaytimeCycle(player);
	},

	playerRemoving(player: Player) {
		readyPlayers.delete(player);

		const existingThread = playtimeThreads.get(player);
		if (existingThread) {
			task.cancel(existingThread);
			playtimeThreads.delete(player);
		}

		PlayerStateService.remove(player);
		PlayerDataService.removeProfile(player);
	},

	startPlaytimeCycle(player: Player) {
		const thread = task.spawn(() => {
			while (player.IsDescendantOf(Players)) {
				task.wait(1);
				PlayerDataService.increment(player, ["Playtime"], 1);
			}
		});

		playtimeThreads.set(player, thread);
	},

	clientReady(player: Player) {
		if (readyPlayers.has(player)) return;

		this.add(player);
		readyPlayers.add(player);

		PlayerDataService.send(player);
		PlayerStateService.send(player);

		this.PlayerReady.Fire(player);
	},

	isReady(player: Player): boolean {
		return readyPlayers.has(player);
	},

	getReadyPlayers(): Player[] {
		const result: Player[] = [];
		for (const player of readyPlayers) {
			result.push(player);
		}
		return result;
	},
};