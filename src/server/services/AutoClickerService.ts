// server/services/AutoClickerService.ts
import { Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { autoClickRate, getUpgradeLevel } from "shared/config/Upgrades";
import { ClicksService } from "server/services/ClicksService";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerService } from "server/services/PlayerService";

/** Серверный автокликер: каждый клик проходит через общий click pipeline отдельно. */
function runLoop(player: Player) {
	while (player.IsDescendantOf(Players)) {
		const data = PlayerDataService.getData(player);
		const rate = data?.AutoClick ? math.min(autoClickRate(getUpgradeLevel(data, "AutoClicker")), 5) : 0;

		if (rate <= 0) {
			task.wait(0.1);
			continue;
		}

		// Ждём интервал одного клика, а не копим клики для пакетного начисления.
		task.wait(1 / rate);

		// Повторно проверяем состояние после yield: игрок мог выключить автокликер.
		const currentData = PlayerDataService.getData(player);
		const currentRate = currentData?.AutoClick
			? math.min(autoClickRate(getUpgradeLevel(currentData, "AutoClicker")), 5)
			: 0;
		if (currentRate > 0) ClicksService.performClicks(player, 1);
	}
}

export const AutoClickerService: ServiceModule = {
	Id: "AutoClickerService",
	DependsOn: ["ClicksService", "PlayerService"],

	Init() {
		PlayerService.SessionReady.connect((player) => runLoop(player));
	},
};
