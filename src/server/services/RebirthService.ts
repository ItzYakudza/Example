// server/services/RebirthService.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { MAX_REBIRTHS, rebirthCost, rebirthGems } from "shared/config/Economy";

/**
 * Реберт: за Clicks >= rebirthCost(Rebirths) обнуляем Clicks, +1 Rebirths и выдаём гемы.
 * Все условия проверяет сервер, клиент только просит. Обработчик не yield'ит,
 * поэтому между проверкой и изменением данных ничего не может вклиниться.
 */
export const RebirthService: ServiceModule & {
	tryRebirth(player: Player): boolean;
} = {
	Id: "RebirthService",
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServer("Rebirth", (player) => {
			this.tryRebirth(player);
		});
	},

	tryRebirth(player: Player): boolean {
		const data = PlayerDataService.getData(player);
		if (!data) return false;

		if (data.Rebirths >= MAX_REBIRTHS) return false;
		if (data.Clicks < rebirthCost(data.Rebirths)) return false;

		const gems = rebirthGems(data.Rebirths);

		PlayerDataService.set(player, ["Clicks"], 0);
		PlayerDataService.increment(player, ["Rebirths"], 1);
		PlayerDataService.increment(player, ["Gems"], gems);
		return true;
	},
};
