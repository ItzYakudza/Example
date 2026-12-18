import type { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { ARENA, PLAYTIME_DROPS } from "shared/config/Arena";
import { Network } from "shared/network/Network";
import { PlayerDataService } from "./PlayerDataService";

let lifecycle = new Connector();
export const BoostService: ServiceModule = {
	Id: "BoostService",
	DependsOn: ["PlayerService"],
	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		Network.onServer("UsePotion", (player, kind) => {
			const data = PlayerDataService.getData(player);
			if (!data || data.Potions[kind] < 1) return;
			const expiry = math.max(os.time(), data.BoostUntil[kind]) + ARENA.PotionTime;
			if (PlayerDataService.decrement(player, ["Potions", kind], 1)) {
				PlayerDataService.set(player, ["BoostUntil", kind], expiry);
			}
		});
		lifecycle.add(PlayerDataService.onChanged.connect((player, action) => {
			if (action.Path[0] !== "Playtime" || action.Delta !== 1) return;
			const data = PlayerDataService.getData(player);
			if (!data) return;
			const day = math.floor(os.time() / 86400);
			if (data.PlaytimeRewards.Day !== day) {
				PlayerDataService.set(player, ["PlaytimeRewards"], { Day: day, Seconds: 0, Claimed: 0 });
			}
			const reward = PLAYTIME_DROPS[data.PlaytimeRewards.Claimed];
			if (!reward) return;
			PlayerDataService.increment(player, ["PlaytimeRewards", "Seconds"], 1);
			if (data.PlaytimeRewards.Seconds >= reward.Minutes * 60) {
				PlayerDataService.incrementMany(player, [
					[["PlaytimeRewards", "Claimed"], 1], [["Potions", reward.Kind], 1],
				]);
				Network.fireClient("PetNotice", player, "+1 " + reward.Kind + " potion • Open Boosts");
			}
		}));
	},
	Destroy() { lifecycle.dispose(); },
};
