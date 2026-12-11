// server/services/AutoClickerService.ts
import { Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { autoClickRate, getUpgradeLevel } from "shared/config/Upgrades";
import { ClicksService } from "server/services/ClicksService";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerService } from "server/services/PlayerService";

const TICK = 0.25;

/** Автокликер: пока включён и куплен апгрейд, раз в TICK добавляет накопленные клики. */
function runLoop(player: Player) {
	let accumulated = 0;

	while (player.IsDescendantOf(Players)) {
		task.wait(TICK);

		const data = PlayerDataService.getData(player);
		if (!data) {
			accumulated = 0;
			continue;
		}

		const upgradeRate = autoClickRate(getUpgradeLevel(data, "AutoClicker"));
		const rate = data.AutoClick && upgradeRate > 0 ? upgradeRate : 0;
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
