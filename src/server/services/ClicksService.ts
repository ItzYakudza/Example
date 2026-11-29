// server/services/ClicksService.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { MAX_CLICKS, clickAmount } from "shared/config/Economy";
import { getUpgradeLevel } from "shared/config/Upgrades";

/**
 * Клики игрока: ручные (событие Click) и автоматические (AutoClickerService).
 * Формула прироста и потолок в shared/config/Economy.ts.
 * Частота ручных вызовов ограничена в Events.ts (RATE_LIMITS.Click).
 */
export const ClicksService: ServiceModule & {
	/** Выполняет count кликов подряд, возвращает сколько Clicks добавлено. */
	performClicks(player: Player, count: number): number;
} = {
	Id: "ClicksService",
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServer("Click", (player) => {
			this.performClicks(player, 1);
		});
	},

	performClicks(player: Player, count: number): number {
		const data = PlayerDataService.getData(player);
		if (!data || count <= 0) return 0;

		const power = getUpgradeLevel(data, "ClickPower");

		// Клики считаем по очереди: каждый следующий зависит от уже набранной суммы
		let clicks = data.Clicks;
		let total = 0;
		for (let i = 0; i < count; i++) {
			const amount = math.min(clickAmount(clicks, data.Rebirths, power), MAX_CLICKS - clicks);
			if (amount <= 0) break;
			clicks += amount;
			total += amount;
		}

		// Счётчик нажатий меняем без отправки клиенту: его синхронизирует AchievementService раз в секунду
		data.ClickCount += count;

		if (total > 0) PlayerDataService.increment(player, ["Clicks"], total);
		return total;
	},
};
