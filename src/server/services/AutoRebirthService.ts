import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import { REBIRTH_OPTIONS, rebirthOptionIndex } from "shared/config/RebirthOptions";
import { getUpgradeLevel, rebirthSlots } from "shared/config/Upgrades";
import { ownsPass } from "shared/config/Monetization";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerService } from "server/services/PlayerService";
import { RebirthService } from "server/services/RebirthService";

/** Auto rebirth reacts to authoritative data changes instead of polling every player. */
const processing = new Set<Player>();
let lifecycle = new Connector();

function tryAutoRebirth(player: Player) {
	if (processing.has(player)) return;
	processing.add(player);
	try {
		const data = PlayerDataService.getData(player);
		if (!data || !data.AutoRebirth.Enabled || !ownsPass(data, "AutoRebirth")) return;
		const slots = math.min(rebirthSlots(getUpgradeLevel(data, "RebirthSlots")), REBIRTH_OPTIONS.size());
		const selectedCount = data.AutoRebirth.RebirthCount;
		if (selectedCount > 0) {
			const index = rebirthOptionIndex(selectedCount);
			if (index >= 0 && index < slots) RebirthService.tryRebirth(player, selectedCount);
			return;
		}
		// With no explicit selection, use the largest currently affordable unlocked option.
		for (let index = slots - 1; index >= 0; index--) {
			const candidate = REBIRTH_OPTIONS[index];
			if (candidate !== undefined && RebirthService.tryRebirth(player, candidate)) return;
		}
	} finally {
		processing.delete(player);
	}
}

function affectsAutoRebirth(path: (string | number)[]): boolean {
	const root = path[0];
	return root === "Clicks" || root === "Rebirths" || root === "AutoRebirth" ||
		root === "Upgrades" || root === "GamePasses";
}

export const AutoRebirthService: ServiceModule = {
	Id: "AutoRebirthService",
	DependsOn: ["PlayerDataService", "PlayerService", "RebirthService"],
	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		Network.onServer("SetAutoRebirth", (player, enabled) => {
			const data = PlayerDataService.getData(player);
			if (!data || !typeIs(enabled, "boolean") || (enabled && !ownsPass(data, "AutoRebirth"))) return;
			PlayerDataService.set(player, ["AutoRebirth", "Enabled"], enabled);
		});
		Network.onServer("SetAutoRebirthCount", (player, count) => {
			const data = PlayerDataService.getData(player);
			if (!data || !typeIs(count, "number")) return;
			if (count === 0) {
				PlayerDataService.set(player, ["AutoRebirth", "RebirthCount"], 0);
				return;
			}
			const index = rebirthOptionIndex(count);
			const slots = math.min(rebirthSlots(getUpgradeLevel(data, "RebirthSlots")), REBIRTH_OPTIONS.size());
			if (index < 0 || index >= slots) return;
			PlayerDataService.set(player, ["AutoRebirth", "RebirthCount"], count);
		});
		lifecycle.add(PlayerDataService.onChanged.connect((player, action) => {
			if (affectsAutoRebirth(action.Path)) tryAutoRebirth(player);
		}));
		lifecycle.add(PlayerService.SessionReady.connect(tryAutoRebirth));
	},

	Destroy() {
		lifecycle.dispose();
		lifecycle = new Connector();
		processing.clear();
	},
};
