// server/services/DailyService.ts
import { Network } from "shared/network/Network";
import { DailyResult } from "shared/network/Events";
import { ServiceModule } from "shared/Bootstrap";
import { rewardClickAmount } from "shared/config/Economy";
import { DAILY_REWARDS, dailyState } from "shared/config/Daily";
import { isFeatureUnlocked } from "shared/config/Progression";
import { PlayerDataService } from "server/services/PlayerDataService";

function fail(message: string): DailyResult {
	return { Success: false, Message: message };
}

/** Ежедневная награда: раз в DAILY_COOLDOWN секунд, стрик сгорает после DAILY_STREAK_WINDOW. Всё считает сервер. */
export const DailyService: ServiceModule & {
	claim(player: Player): DailyResult;
} = {
	Id: "DailyService",
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServerInvoke("ClaimDaily", (player) => this.claim(player));
	},

	claim(player: Player): DailyResult {
		const data = PlayerDataService.getData(player);
		if (!data) return fail("Try again in a moment");
		if (!isFeatureUnlocked(data, "Daily")) return fail("Daily rewards are locked.");

		const now = os.time();
		const state = dailyState(data.DailyStreak, data.LastDaily, now);
		if (!state.Claimable) return fail("Come back later");

		const reward = DAILY_REWARDS[state.Day];
		const gems = reward.Gems !== undefined ? math.floor(reward.Gems * state.Bonus) : 0;
		let clicks = 0;
		if (reward.ClickBurst !== undefined) {
			const perClick = rewardClickAmount(data.Rebirths, data.Upgrades.ClickPower ?? 0, data.Pets ?? []);
			clicks = perClick * reward.ClickBurst * state.Bonus;
		}

		// Стрик мог сгореть: записываем уже пересчитанное значение + 1
		PlayerDataService.set(player, ["DailyStreak"], state.Streak + 1);
		PlayerDataService.set(player, ["LastDaily"], now);
		if (gems > 0) PlayerDataService.increment(player, ["Gems"], gems);
		if (clicks > 0) PlayerDataService.increment(player, ["Clicks"], clicks);

		return { Success: true, Message: `Day ${state.Day + 1} reward claimed!` };
	},
};
