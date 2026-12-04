// server/services/ClicksService.ts
import { Workspace } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerStateService } from "server/services/PlayerStateService";
import { AchievementService } from "server/services/AchievementService";
import { GlobalEvent } from "server/state/GlobalEvent";
import { clickAmount } from "shared/config/Economy";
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

		let perClick = clickAmount(data.Rebirths, getUpgradeLevel(data, "ClickPower")) * GlobalEvent.getMultiplier();

		let crit = false;
		let gemFind = 0;

		if (manual) {
			// Комбо. Время берём серверное и синхронизированное с клиентом:
			// по нему же клиент считает, сколько серии осталось.
			const now = Workspace.GetServerTimeNow();
			const state = combos.get(player) ?? { Count: 0, Last: 0 };

			const window = comboWindow(getUpgradeLevel(data, "ComboKeeper"));
			const [newCount, newLast] = advanceCombo(state.Count, state.Last, now, window);

			// Клиент рисует комбо только из состояния сервера. Шлём, когда серия реально изменилась:
			// либо выросло число кликов, либо серия сбросилась/перезапустилась.
			const changed = newCount !== state.Count || newLast !== state.Last;
			state.Count = newCount;
			state.Last = newLast;

			// Всегда держим состояние в map: иначе клик, не нарастивший комбо (слишком частый),
			// обнулял бы серию на следующем клике
			combos.set(player, state);

			if (changed) {
				PlayerStateService.set(player, ["ComboCount"], newCount);
				PlayerStateService.set(player, ["ComboExpiresAt"], newLast + window);
			}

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

		const total = perClick * count;

		// Крит и находка гемов считаются только когда клик реально что-то принёс
		const gained = total > 0;

		const changes: Array<[Path, number]> = [[["ClickCount"], count]];
		if (gained) changes.push([["Clicks"], total]);
		if (gained && crit) changes.push([["CritCount"], 1]);
		if (gained && gemFind > 0) changes.push([["Gems"], gemFind]);
		PlayerDataService.incrementMany(player, changes);

		// Крит-эффект на клиенте. Отдельным событием, потому что сумма уже пришла
		// обычным DataUpdate: клиенту нужно только показать «CRIT! +N».
		if (gained && crit) {
			Network.fireClient("CritClick", player, total);
		}

		AchievementService.check(player);
		return total;
	},
};
