// server/services/ClicksService.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerStateService } from "server/services/PlayerStateService";
import { AchievementService } from "server/services/AchievementService";
import { GlobalEvent } from "server/state/GlobalEvent";
import {
	COMBO_WINDOW,
	advanceCombo,
	CRIT_CHANCE,
	CRIT_MULTIPLIER,
	FLOAT_GUARD,
	clickAmount,
	comboMultiplier,
} from "shared/config/Economy";
import { Path } from "shared/utils/Path";
import { getUpgradeLevel } from "shared/config/Upgrades";

interface ComboState {
	Count: number;
	Last: number;
}

const combos = new Map<Player, ComboState>();

/**
 * Клики игрока: ручные (событие Click) и автоматические (AutoClickerService).
 * Прирост = сила от ребертов x апгрейд ClickPower x событие. Ручные клики ещё получают комбо и шанс крита.
 * Формулы и константы в shared/config/Economy.ts. Частота ручных вызовов ограничена в Events.ts.
 */
export const ClicksService: ServiceModule & {
	/** Выполняет count кликов, возвращает сколько Clicks добавлено. manual=true: комбо и крит (один клик). */
	performClicks(player: Player, count: number, manual?: boolean): number;
} = {
	Id: "ClicksService",
	DependsOn: ["PlayerDataService", "AchievementService"],

	Init() {
		Network.onServer("Click", (player) => {
			this.performClicks(player, 1, true);
		});
	},

	PlayerRemoving(player: Player) {
		combos.delete(player);
	},

	performClicks(player: Player, count: number, manual = false): number {
		const data = PlayerDataService.getData(player);
		if (!data || count <= 0) return 0;

		let perClick =
			clickAmount(data.Rebirths, getUpgradeLevel(data, "ClickPower")) * GlobalEvent.getMultiplier();
		let crit = false;

		if (manual) {
			// Комбо: клики чаще раза в COMBO_WINDOW секунд наращивают множитель
			const now = os.clock();
			const state = combos.get(player) ?? { Count: 0, Last: 0 };
			const [newCount, newLast] = advanceCombo(state.Count, state.Last, now);
			state.Count = newCount;
			if (newLast !== state.Last) {
				state.Last = newLast;
				PlayerStateService.set(player, ["ComboExpiresAt"], newLast + COMBO_WINDOW);
			}
			combos.set(player, state);
			perClick *= comboMultiplier(state.Count);

			if (math.random() < CRIT_CHANCE) {
				perClick *= CRIT_MULTIPLIER;
				crit = true;
			}
		}

		const total = math.min(perClick * count, FLOAT_GUARD - data.Clicks);

		// Clicks и ClickCount уходят одним пакетом: прогресс ачивок обновляется в тот же кадр
		const changes: Array<[Path, number]> = [[["ClickCount"], count]];
		if (total > 0) changes.push([["Clicks"], total]);
		if (crit) changes.push([["CritCount"], 1]);
		if (gemFind > 0) changes.push([["Gems"], gemFind]);
		PlayerDataService.incrementMany(player, changes);

		if (total > 0) {
			if (crit) Network.fireClient("CritClick", player, total);
		}

		AchievementService.check(player);
		return total;
	},
};
