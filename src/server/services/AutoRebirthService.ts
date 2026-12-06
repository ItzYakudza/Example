import { Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { REBIRTH_OPTIONS, rebirthOptionIndex } from "shared/config/RebirthOptions";
import { getUpgradeLevel, rebirthSlots } from "shared/config/Upgrades";
import { ownsPass } from "shared/config/Monetization";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerService } from "server/services/PlayerService";
import { RebirthService } from "server/services/RebirthService";

const TICK = 0.25;

function runLoop(player: Player) {
	while (player.IsDescendantOf(Players)) {
		task.wait(TICK);

		const data = PlayerDataService.getData(player);
		if (!data || !data.Auto.Rebirth || !ownsPass(data, "AutoRebirth")) continue;

		const count = data.Auto.RebirthCount;
		const index = rebirthOptionIndex(count);
		const slots = math.min(rebirthSlots(getUpgradeLevel(data, "RebirthSlots")), REBIRTH_OPTIONS.size());
		if (index < 0 || index >= slots) continue;
		RebirthService.tryRebirth(player, count);
	}
}

export const AutoRebirthService: ServiceModule = {
	Id: "AutoRebirthService",
	DependsOn: ["PlayerDataService", "PlayerService", "RebirthService"],

	Init() {
		Network.onServer("SetAutoRebirth", (player, enabled) => {
			const data = PlayerDataService.getData(player);
			if (!data || (enabled && !ownsPass(data, "AutoRebirth"))) return;
			PlayerDataService.set(player, ["Auto", "Rebirth"], enabled);
		});

		Network.onServer("SetAutoRebirthCount", (player, count) => {
			const data = PlayerDataService.getData(player);
			if (!data || !typeIs(count, "number")) return;
			const index = rebirthOptionIndex(count);
			const slots = math.min(rebirthSlots(getUpgradeLevel(data, "RebirthSlots")), REBIRTH_OPTIONS.size());
			if (index < 0 || index >= slots) return;
			PlayerDataService.set(player, ["Auto", "RebirthCount"], count);
		});

		Network.onServer("SetAutoRebirthOrder", (player, descending) => {
			if (!PlayerDataService.getData(player)) return;
			PlayerDataService.set(player, ["Auto", "RebirthDescending"], descending);
		});

		PlayerService.SessionReady.connect((player) => runLoop(player));
	},
};
