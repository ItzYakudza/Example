// server/services/ClicksService.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { MAX_CLICKS, clickAmount } from "shared/config/Economy";

/**
 * Handles client click actions → increments PlayerData.Clicks.
 * Формула прироста и потолок в shared/config/Economy.ts.
 * Частота вызовов ограничена в Events.ts (RATE_LIMITS.Click).
 */
export const ClicksService: ServiceModule = {
	Id: "ClicksService",
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServer("Click", (player) => {
			const data = PlayerDataService.getData(player);
			if (!data) return;

			const amount = math.min(clickAmount(data.Clicks, data.Rebirths), MAX_CLICKS - data.Clicks);
			if (amount <= 0) return;

			PlayerDataService.increment(player, ["Clicks"], amount);
		});
	},
};
