// server/services/AutoClickerService.ts
import { Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { autoClickRate, FAST_AUTO_RATE, getUpgradeLevel } from "shared/config/Upgrades";
import { ClicksService } from "server/services/ClicksService";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerService } from "server/services/PlayerService";
import { ownsPass } from "shared/config/Monetization";
import { isFeatureUnlocked } from "shared/config/Progression";

const TICK = 0.25;

/** Автокликер: пока включён и куплен апгрейд, раз в TICK добавляет накопленные клики. */
function runLoop(player: Player) {
	let accumulated = 0;

	while (player.IsDescendantOf(Players)) {
		task.wait(TICK);

		const data = PlayerDataService.getData(player);
		if (!data || !isFeatureUnlocked(data, "Click")) {
			accumulated = 0;
			continue;
		}

		const upgradeRate = autoClickRate(getUpgradeLevel(data, "AutoClicker"));
		const freePart = data.AutoClick.Free && upgradeRate > 0 ? upgradeRate : 0;

		const hasFast = ownsPass(data, "AutoClicker");
		const fastPart = data.AutoClick.Fast && hasFast ? FAST_AUTO_RATE : 0;

		const rate = freePart + fastPart;
		if (rate <= 0) {
			accumulated = 0;
			continue;
		}
		accumulated += rate * TICK;

		const whole = math.floor(accumulated);
		if (whole >= 1) {
			accumulated -= whole;
			ClicksService.performClicks(player, whole);
		}
	}
}

export const AutoClickerService: ServiceModule = {
	Id: "AutoClickerService",
	DependsOn: ["ClicksService", "PlayerService"],

	Init() {
		PlayerService.SessionReady.connect((player) => runLoop(player));
	},
};
