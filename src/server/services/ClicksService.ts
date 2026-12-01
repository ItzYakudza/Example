// server/services/ClicksService.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerStateService } from "server/services/PlayerStateService";
import { AchievementService } from "server/services/AchievementService";
import { GlobalEvent } from "server/state/GlobalEvent";
import { FLOAT_GUARD, clickAmount } from "shared/config/Economy";
import {
	advanceCombo,
	comboMultiplier,
	comboWindow,
	comboBonus,
	comboCap,
	critChance,
	critMultiplier,
	gemFindChance,
	gemFindAmount,
	autoPowerMultiplier,
} from "shared/config/ClickBonuses";
import { Path } from "shared/utils/Path";
import { getUpgradeLevel } from "shared/config/Upgrades";

interface ComboState {
	Count: number;
	Last: number;
}

const combos = new Map<Player, ComboState>();

/**
 * Клики игрока: ручные (событие Click) и автоматические (AutoClickerService).
 * Прирост = сила от ребертов × апгрейд ClickPower × событие.
 * Ручные клики ещё получают комбо, крит и шанс находки гемов.
 * Автоклики получают множитель AutoPower.
 */
export const ClicksService: ServiceModule & {
	/** Выполняет count кликов, возвращает сколько Clicks добавлено. manual=true: комбо, крит, гемы. */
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
		let gemFind = 0;

		if (manual) {
			// Комбо
			const now = os.clock();
			const state = combos.get(player) ?? { Count: 0, Last: 0 };

			const window = comboWindow(getUpgradeLevel(data, "ComboKeeper"));
			const [newCount, newLast] = advanceCombo(state.Count, state.Last, now, window);
			state.Count = newCount;

			if (newLast !== state.Last) {
				state.Last = newLast;
				PlayerStateService.set(player, ["ComboExpiresAt"], newLast + window);
			}
			combos.set(player, state);

			const bonus = comboBonus(getUpgradeLevel(data, "ComboPower"));
			const cap = comboCap(getUpgradeLevel(data, "ComboSpeed"));
			perClick *= comboMultiplier(state.Count, bonus, cap);

			// Крит
			if (math.random() < critChance(getUpgradeLevel(data, "CritChance"))) {
				perClick *= critMultiplier(getUpgradeLevel(data, "CritPower"));
				crit = true;
			}

			// Находка гемов
			if (math.random() < gemFindChance(getUpgradeLevel(data, "GemFinder"))) {
				gemFind = gemFindAmount(data.Rebirths);
			}
		} else {
			// Автоклики получают множитель AutoPower
			perClick *= autoPowerMultiplier(getUpgradeLevel(data, "AutoPower"));
		}

		const total = math.min(perClick * count, FLOAT_GUARD - data.Clicks);

		const changes: Array<[Path, number]> = [[["ClickCount"], count]];
		if (total > 0) changes.push([["Clicks"], total]);
		if (crit) changes.push([["CritCount"], 1]);
		if (gemFind > 0) changes.push([["Gems"], gemFind]);
		PlayerDataService.incrementMany(player, changes);

		if (total > 0 && crit) {
			Network.fireClient("CritClick", player, total);
		}

		AchievementService.check(player);
		return total;
	},
};