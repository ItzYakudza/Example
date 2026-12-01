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
		print("RebirthService.Init");
		Network.onServer("Rebirth", (player, count) => {
			this.tryRebirth(player, count);
		});
	},

tryRebirth(player: Player, count: number): boolean {
	print(`[Rebirth] ${player.Name} requested count=${count}`);

	const index = rebirthOptionIndex(count);
	print(`[Rebirth] Option index=${index}`);

	if (index < 0) {
		print("[Rebirth] REJECTED: invalid option");
		return false;
	}

	const data = PlayerDataService.getData(player);
	if (!data) {
		print("[Rebirth] REJECTED: no player data");
		return false;
	}

	const slotsLevel = getUpgradeLevel(data, "RebirthSlots");
	const slots = rebirthSlots(slotsLevel);

	print(`[Rebirth] Slots level=${slotsLevel}, unlocked=${slots}, requested index=${index}`);

	if (index >= slots) {
		print("[Rebirth] REJECTED: slot locked");
		return false;
	}

	const requiredClicks = rebirthBatchCost(data.Rebirths, count);
	print(`[Rebirth] Clicks=${data.Clicks}, required=${requiredClicks}`);

	if (data.Clicks < requiredClicks) {
		print("[Rebirth] REJECTED: insufficient clicks");
		return false;
	}

	const gemLevel = getUpgradeLevel(data, "GemBoost");
	const gems = rebirthBatchGems(data.Rebirths, count, gemLevel);

	print(`[Rebirth] GemBoost=${gemLevel}, reward=${gems}`);

	PlayerDataService.set(player, ["Clicks"], 0);
	PlayerDataService.increment(player, ["Rebirths"], count);
	PlayerDataService.increment(player, ["Gems"], gems);

	print(`[Rebirth] SUCCESS: +${count} rebirths, +${gems} gems`);

	AchievementService.check(player);
	return true;
},
};
