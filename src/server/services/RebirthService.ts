import { Network } from "shared/network/Network";
import type { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "./PlayerDataService";
import { arenaGems, startingShards, targetWave } from "shared/config/Economy";
import { ownsPass } from "shared/config/Monetization";
import { Signal } from "shared/utils/Signal";

export const RebirthService: ServiceModule & {
	completed: Signal<[player: Player, rank: number]>;
	tryRebirth(player: Player, count: number): boolean;
} = {
	Id: "RebirthService",
	DependsOn: ["PlayerDataService"],
	completed: new Signal<[player: Player, rank: number]>(),
	Init() {
		Network.onServer("Rebirth", (player, count) => this.tryRebirth(player, count));
	},
	tryRebirth(player, count) {
		const data = PlayerDataService.getData(player);
		if (!data || count !== 1 || data.RunBest < targetWave(data.Rebirths)) return false;
		const gems = arenaGems(data.Rebirths, data.Upgrades.GemBoost ?? 0, ownsPass(data, "VIP"));
		const pets = data.Pets.map(stack => ({
			...stack, Instances: stack.Instances.map(pet => ({ ...pet, Level: 1 })),
		}));
		// Invalidate eligibility before publishing any reward signals.
		if (!PlayerDataService.set(player, ["RunBest"], 0)) return false;
		PlayerDataService.set(player, ["Pets"], pets);
		PlayerDataService.set(player, ["Shards"], startingShards(data.Upgrades.Capital ?? 0));
		PlayerDataService.incrementMany(player, [[["Rebirths"], 1], [["Gems"], gems], [["Tokens"], 1]]);
		this.completed.fire(player, data.Rebirths);
		return true;
	},
	Destroy() { this.completed.clear(); },
};
