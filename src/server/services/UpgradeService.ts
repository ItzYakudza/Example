// server/services/UpgradeService.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { getUpgrade, getUpgradeLevel, upgradeCost } from "shared/config/Upgrades";
import { AchievementService } from "server/services/AchievementService";
import { PlayerDataService } from "server/services/PlayerDataService";
import { ownsPass } from "shared/config/Monetization";

/** Покупка апгрейдов за гемы и переключатель автокликера. Все проверки на сервере. */
export const UpgradeService: ServiceModule & {
	buy(player: Player, id: string): boolean;
	setAuto(player: Player, which: "Base" | "Fast", enabled: boolean): boolean;
} = {
	Id: "UpgradeService",
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServer("BuyUpgrade", (player, id) => {
			this.buy(player, id);
		});
		Network.onServer("SetAuto", (player, which, enabled) => {
			if (which !== "Base" && which !== "Fast") return;
			this.setAuto(player, which, enabled);
		});
	},

	buy(player: Player, id: string): boolean {
		const def = getUpgrade(id);
		const data = PlayerDataService.getData(player);
		if (!def || !data) return false;

		if (data.Rebirths < def.RequiredRebirths) return false;

		const level = getUpgradeLevel(data, def.Id);
		if (level >= def.MaxLevel) return false;

		const cost = upgradeCost(def, level);
		if (data.Gems < cost) return false;

		PlayerDataService.decrement(player, ["Gems"], cost);
		PlayerDataService.set(player, ["Upgrades", def.Id], level + 1);
		AchievementService.check(player);
		return true;
	},

	setAuto(player: Player, which: "Base" | "Fast", enabled: boolean) {
		const data = PlayerDataService.getData(player);
		if (!data) return false;

		if (which === "Base") {
			if (enabled && getUpgradeLevel(data, "AutoClicker") <= 0) return false;
		} else {
			if (enabled && !ownsPass(data, "AutoClickerPro")) return false;
		}

		if (data.Auto[which] === enabled) return true;
		PlayerDataService.set(player, ["Auto", which], enabled);
		return true;
	}
};
