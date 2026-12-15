// server/services/SpinService.ts
import { Network } from "shared/network/Network";
import { SpinResult } from "shared/network/Events";
import { ServiceModule } from "shared/Bootstrap";
import { rewardClickAmount } from "shared/config/Economy";
import { flattenPetStacks } from "shared/data/PetStacks";
import { SPIN_COST, SPIN_DURATION, SPIN_FREE_COOLDOWN, SPIN_PRIZES, rollPrize } from "shared/config/Spin";
import { PlayerDataService } from "server/services/PlayerDataService";

/** Выдача приза отложена до конца анимации; если игрок выйдет раньше, приз выдаётся при выходе. */
const pending = new Map<Player, () => void>();
const pendingTimers = new Map<Player, thread>();

function fail(message: string): SpinResult {
	return { Success: false, Message: message, PrizeIndex: 0 };
}

/** Lucky Spin: бесплатный раз в SPIN_FREE_COOLDOWN секунд или за гемы. Приз выбирает и выдаёт сервер. */
export const SpinService: ServiceModule & {
	spin(player: Player): SpinResult;
} = {
	Id: "SpinService",
	// PlayerRemoving идёт в обратном порядке зависимостей: наш хук сработает, пока профиль ещё жив
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServerInvoke("Spin", (player) => this.spin(player));
	},

	PlayerRemoving(player: Player) {
		const grant = pending.get(player);
		if (grant) {
			pending.delete(player);
			const timer = pendingTimers.get(player);
			if (timer) {
				pendingTimers.delete(player);
				pcall(() => task.cancel(timer));
			}
			grant();
		}
	},

	spin(player: Player): SpinResult {
		const data = PlayerDataService.getData(player);
		if (!data) return fail("Try again in a moment");
		if (pending.has(player)) return fail("Already spinning");

		// Оплата: бесплатный спин по таймеру, иначе гемы
		const now = os.time();
		if (now >= data.NextFreeSpin) {
			PlayerDataService.set(player, ["NextFreeSpin"], now + SPIN_FREE_COOLDOWN);
		} else if (data.Gems >= SPIN_COST) {
			PlayerDataService.decrement(player, ["Gems"], SPIN_COST);
		} else {
			return fail("Not enough gems");
		}

		PlayerDataService.increment(player, ["SpinCount"], 1);

		const prizeIndex = rollPrize(math.random());
		const prize = SPIN_PRIZES[prizeIndex];

		const grant = () => {
			const current = PlayerDataService.getData(player);
			if (!current) return;

			if (prize.Gems !== undefined) {
				PlayerDataService.increment(player, ["Gems"], prize.Gems);
			}
			if (prize.ClickBurst !== undefined) {
				const perClick = rewardClickAmount(current.Rebirths, current.Upgrades.ClickPower ?? 0, flattenPetStacks(current.Pets));
				const amount = perClick * prize.ClickBurst;
				if (amount > 0) PlayerDataService.increment(player, ["Clicks"], amount);
			}
		};

		pending.set(player, grant);
		const timer = task.delay(SPIN_DURATION + 0.3, () => {
			pendingTimers.delete(player);
			if (pending.get(player) !== grant) return; // уже выдан при выходе
			pending.delete(player);
			grant();
		});
		pendingTimers.set(player, timer);

		return { Success: true, Message: `You won ${prize.Label}!`, PrizeIndex: prizeIndex };
	},
};
