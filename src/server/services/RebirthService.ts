// server/services/RebirthService.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { rebirthOptionIndex } from "shared/config/RebirthOptions";
import { getUpgradeLevel, rebirthSlots } from "shared/config/Upgrades";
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
		const index = rebirthOptionIndex(count);
		if (index < 0) return false;

		const data = PlayerDataService.getData(player);
		if (!data) return false;

		if (index >= rebirthSlots(getUpgradeLevel(data, "RebirthSlots"))) return false;

		if (data.Clicks < rebirthBatchCost(data.Rebirths, count)) return false;

		const gems = rebirthBatchGems(data.Rebirths, count, getUpgradeLevel(data, "GemBoost"));
		if (gems <= 0 || !math.isfinite(gems)) return false;

		// Write the gem balance as an explicit value instead of relying on the generic increment path.
		// This guarantees the authoritative balance and the replicated Set payload use the same value.
		const nextGems = data.Gems + gems;
		if (!PlayerDataService.set(player, ["Gems"], nextGems)) return false;

		PlayerDataService.set(player, ["Clicks"], 0);
		PlayerDataService.increment(player, ["Rebirths"], count);
		return true;
	},
};
