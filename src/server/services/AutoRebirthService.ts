import type { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import { ownsPass } from "shared/config/Monetization";
import { PlayerDataService } from "./PlayerDataService";
import { RebirthService } from "./RebirthService";

let lifecycle = new Connector();
export const AutoRebirthService: ServiceModule = {
	Id: "AutoRebirthService",
	DependsOn: ["PlayerDataService", "RebirthService"],
	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		Network.onServer("SetAutoRebirth", (player, enabled) => {
			const data = PlayerDataService.getData(player);
			if (data && (!enabled || ownsPass(data, "AutoRebirth"))) PlayerDataService.set(player, ["AutoRebirth"], enabled);
		});
		lifecycle.add(PlayerDataService.onChanged.connect((player, action) => {
			if (action.Path[0] !== "RunBest" && action.Path[0] !== "AutoRebirth") return;
			const data = PlayerDataService.getData(player);
			if (data?.AutoRebirth && ownsPass(data, "AutoRebirth")) RebirthService.tryRebirth(player, 1);
		}));
	},
	Destroy() { lifecycle.dispose(); },
};
