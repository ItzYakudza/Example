import type { ServiceModule } from "shared/Bootstrap";
import { TOKEN_PERKS, ownsPass } from "shared/config/Monetization";
import { Network } from "shared/network/Network";
import { PlayerDataService } from "./PlayerDataService";

/** Token unlocks grant in-game abilities only. No marketplace callbacks. */
export const PurchaseService: ServiceModule = {
	Id: "PurchaseService",
	DependsOn: ["PlayerDataService"],
	Init() {
		Network.onServer("UnlockPerk", (player, id) => {
			const data = PlayerDataService.getData(player);
			const perk = TOKEN_PERKS.find(candidate => candidate.Id === id);
			if (!data || !perk || ownsPass(data, perk.Id) || data.Tokens < perk.Cost) return;
			if (!PlayerDataService.decrement(player, ["Tokens"], perk.Cost)) return;
			if (!PlayerDataService.set(player, ["GamePasses", perk.Id], {
				Owned: true, GiftedBy: 0, AcquiredAt: os.time(),
			})) PlayerDataService.increment(player, ["Tokens"], perk.Cost);
		});
	},
};
