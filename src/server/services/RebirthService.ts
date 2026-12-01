// server/services/RebirthService.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { rebirthOptionIndex } from "shared/config/RebirthOptions";
import { getUpgradeLevel, rebirthSlots } from "shared/config/Upgrades";
import { AchievementService } from "server/services/AchievementService";
import { rebirthBatchCost, rebirthBatchGems } from "shared/config/Economy";

/**
 * Реберт (одиночный или пакетный, без лимита): за Clicks >= rebirthBatchCost обнуляем Clicks,
 * добавляем count к Rebirths и выдаём гемы. Все условия проверяет сервер, клиент только просит.
 * Обработчик не yield'ит, поэтому между проверкой и изменением данных ничего не может вклиниться.
 */
export const RebirthService: ServiceModule & {
	tryRebirth(player: Player, count: number): boolean;
} = {
	Id: "RebirthService",
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServer("Rebirth", (player, count) => {
			this.tryRebirth(player, count);
		});
	},

	tryRebirth(player: Player, count: number): boolean {
		print(`[RebirthService] tryRebirth ${player.Name} x${count}`);
		const index = rebirthOptionIndex(count);
		if (index < 0) return false;

		const data = PlayerDataService.getData(player);
		if (!data) return false;

		if (index >= rebirthSlots(getUpgradeLevel(data, "RebirthSlots"))) return false;

		if (data.Clicks < rebirthBatchCost(data.Rebirths, count)) return false;

		const gems = rebirthBatchGems(data.Rebirths, count, getUpgradeLevel(data, "GemBoost"));

		PlayerDataService.set(player, ["Clicks"], 0);
		PlayerDataService.increment(player, ["Rebirths"], count);
		PlayerDataService.increment(player, ["Gems"], gems);
		AchievementService.check(player);
		return true;
	},
};
