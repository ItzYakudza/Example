import { Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { REBIRTH_OPTIONS } from "shared/config/RebirthOptions";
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

		const slots = math.min(rebirthSlots(getUpgradeLevel(data, "RebirthSlots")), REBIRTH_OPTIONS.size());
		// Choose the largest affordable batch; the arrow setting only changes the UI order.
		for (let i = slots - 1; i >= 0; i--) {
			if (RebirthService.tryRebirth(player, REBIRTH_OPTIONS[i])) break;
		}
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

		Network.onServer("SetAutoRebirthOrder", (player, descending) => {
			if (!PlayerDataService.getData(player)) return;
			PlayerDataService.set(player, ["Auto", "RebirthDescending"], descending);
		});

		PlayerService.SessionReady.connect((player) => runLoop(player));
	},
};
