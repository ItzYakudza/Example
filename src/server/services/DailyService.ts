// server/services/DailyService.ts
import { Network } from "shared/network/Network";
import { DailyResult } from "shared/network/Events";
import { ServiceModule } from "shared/Bootstrap";
import { rewardClickAmount } from "shared/config/Economy";
import { flattenPetStacks } from "shared/data/PetStacks";
import { DAILY_REWARDS, dailyState } from "shared/config/Daily";
import { PlayerDataService } from "server/services/PlayerDataService";
import { ownsPass, VIP_GEM_MULTIPLIER } from "shared/config/Monetization";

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

		const now = os.time();
		const state = dailyState(data.DailyStreak, data.LastDaily, now);
		if (!state.Claimable) return fail("Come back later");

		const reward = DAILY_REWARDS[state.Day];
		const vip = ownsPass(data, "VIP");
		const gems = reward.Gems !== undefined ? math.floor(reward.Gems * state.Bonus * (vip ? VIP_GEM_MULTIPLIER : 1)) : 0;
		let clicks = 0;
		if (reward.ClickBurst !== undefined) {
			const perClick = rewardClickAmount(data.Rebirths, data.Upgrades.ClickPower ?? 0, flattenPetStacks(data.Pets), vip);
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
