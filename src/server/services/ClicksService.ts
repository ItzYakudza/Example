// server/services/ClicksService.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";

/**
 * Handles client click actions → increments PlayerData.Clicks.
 * Частота вызовов ограничена в Events.ts (RATE_LIMITS.Click).
 */
export const ClicksService: ServiceModule = {
	Id: "ClicksService",
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServer("Click", (player) => {
			const data = PlayerDataService.getData(player);
			if (!data) return;

			const amount = 1 + (data.Clicks * 0.05);
			if (amount <= 0) return;

			PlayerDataService.increment(player, ["Clicks"], amount);
		});
	},
};
