// server/services/CodeService.ts
import { Network } from "shared/network/Network";
import { RedeemResult } from "shared/network/Events";
import { ServiceModule } from "shared/Bootstrap";
import { FLOAT_GUARD } from "shared/config/Economy";
import { AchievementService } from "server/services/AchievementService";
import { CODES, CodeReward } from "server/config/Codes";
import { PlayerDataService } from "server/services/PlayerDataService";
import { formatCompact } from "shared/utils/FormatNumber";

/** Приводит ввод игрока к виду ключей CODES: без пробелов, заглавными. */
function normalize(raw: string): string {
	const [stripped] = string.gsub(raw, "%s+", "");
	return string.upper(stripped);
}

function fail(message: string): RedeemResult {
	return { Success: false, Message: message };
}

/** Промокоды: один код можно использовать один раз на игрока, награды выдаёт сервер. */
export const CodeService: ServiceModule & {
	redeem(player: Player, raw: string): RedeemResult;
} = {
	Id: "CodeService",
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServerInvoke("RedeemCode", (player, code) => this.redeem(player, code));
	},

	redeem(player: Player, raw: string): RedeemResult {
		const data = PlayerDataService.getData(player);
		if (!data) return fail("Try again in a moment");

		const code = normalize(raw);
		if (code === "") return fail("Enter a code");

		const reward = CODES[code] as CodeReward | undefined;
		if (reward === undefined) return fail("Invalid code");

		if ((data.RedeemedCodes as Record<string, boolean | undefined>)[code] === true) {
			return fail("You already used this code");
		}

		// Помечаем раньше выдачи наград: так код нельзя использовать дважды, даже если вызовы придут подряд
		PlayerDataService.set(player, ["RedeemedCodes", code], true);

		const parts: string[] = [];
		if (reward.Gems !== undefined && reward.Gems > 0) {
			PlayerDataService.increment(player, ["Gems"], reward.Gems);
			parts.push(`+${formatCompact(reward.Gems)} gems`);
		}
		if (reward.Clicks !== undefined && reward.Clicks > 0) {
			const amount = math.min(reward.Clicks, FLOAT_GUARD - data.Clicks);
			if (amount > 0) {
				PlayerDataService.increment(player, ["Clicks"], amount);
				parts.push(`+${formatCompact(reward.Clicks)} clicks`);
			}
		}

		AchievementService.check(player);
		return { Success: true, Message: `Redeemed! ${parts.join(", ")}` };
	},
};
