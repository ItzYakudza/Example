// server/services/AutoClickerService.ts
import { Players } from "@rbxts/services";
import { Connector } from "shared/Connector";
import { ServiceModule } from "shared/Bootstrap";
import { autoClickRate, getUpgradeLevel } from "shared/config/Upgrades";
import { ClicksService } from "server/services/ClicksService";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerService } from "server/services/PlayerService";

let lifecycle = new Connector();
const playerScopes = new Map<Player, Connector>();

/** Серверный автокликер: каждый клик проходит через общий click pipeline отдельно. */
function runLoop(player: Player, scope: Connector) {
	while (scope.isConnected() && player.IsDescendantOf(Players)) {
		const data = PlayerDataService.getData(player);
		const rate = data?.AutoClick ? autoClickRate(getUpgradeLevel(data, "AutoClicker")) : 0;

		if (rate <= 0) {
			task.wait(0.1);
			continue;
		}

		// Ждём интервал одного клика, а не копим клики для пакетного начисления.
		task.wait(1 / rate);

		// Повторно проверяем состояние после yield: игрок мог выключить автокликер.
		const currentData = PlayerDataService.getData(player);
		const currentRate = currentData?.AutoClick
			? autoClickRate(getUpgradeLevel(currentData, "AutoClicker"))
			: 0;
		if (currentRate > 0) ClicksService.performClicks(player, 1);
	}
}

export const AutoClickerService: ServiceModule = {
	Id: "AutoClickerService",
	DependsOn: ["ClicksService", "PlayerService"],

	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		lifecycle.add(PlayerService.SessionReady.connect((player) => {
			if (playerScopes.has(player)) return;
			const scope = lifecycle.child();
			playerScopes.set(player, scope);
			scope.spawn(() => runLoop(player, scope));
		}));
		lifecycle.connect(Players.PlayerRemoving, player => {
			playerScopes.get(player)?.dispose();
			playerScopes.delete(player);
		});
	},

	Destroy() {
		lifecycle.dispose();
		for (const [, scope] of playerScopes) scope.dispose();
		playerScopes.clear();
		lifecycle = new Connector();
	},
};
