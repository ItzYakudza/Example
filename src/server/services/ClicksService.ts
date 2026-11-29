// server/services/ClicksService.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";

/**
 * Верхняя граница Clicks. Формула ниже растёт быстро, и без границы число уходит в inf,
 * а DataStore не умеет сохранять inf/NaN (профиль перестанет сохраняться).
 * 1e30 укладывается в суффиксы formatCompact (до 1e33).
 */
const MAX_CLICKS = 1e30;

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

			const amount = math.min(1 + data.Clicks * 0.05, MAX_CLICKS - data.Clicks);
			if (amount <= 0) return;

			PlayerDataService.increment(player, ["Clicks"], amount);
		});
	},
};
