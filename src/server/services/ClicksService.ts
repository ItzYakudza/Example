// server/services/ClicksService.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";

/**
 * Handles client click actions → increments PlayerData.Clicks.
 */
export const ClicksService: ServiceModule = {
	Id: "ClicksService",
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServer("Click", (player) => {
			const data = PlayerDataService.getData(player);
			if (!data) return;

			PlayerDataService.increment(player, ["Clicks"], data.Clicks * 2 + 1);
		});
	},
};