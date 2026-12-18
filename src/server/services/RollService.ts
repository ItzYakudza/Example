import { HttpService, Workspace } from "@rbxts/services";
import { Connector } from "shared/Connector";
import type { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { upgradeFactor } from "shared/config/CombatBonuses";
import { ARENA, guaranteedVariant, rollDelay, rollSpecies } from "shared/config/Arena";
import { petInventoryLimit, rollShiny } from "shared/config/Pets";
import { ownsPass } from "shared/config/Monetization";
import { petStackCount, type PetRecord } from "shared/data/PetStacks";
import { PetService } from "./PetService";
import { PlayerDataService } from "./PlayerDataService";
import { PlayerStateService } from "./PlayerStateService";

const timers = new Map<Player, Connector>();

function roll(player: Player) {
	const data = PlayerDataService.getData(player);
	const state = PlayerStateService.getState(player);
	if (!data || !state || !timers.has(player)) return;
	const now = Workspace.GetServerTimeNow();
	if (now < state.NextRoll) return;
	const free = petInventoryLimit(data.Upgrades.PetStorage ?? 0) - petStackCount(data.Pets);
	if (free <= 0) {
		if (data.AutoRoll) PlayerDataService.set(player, ["AutoRoll"], false);
		Network.fireClient("PetNotice", player, "Inventory full. Fuse spare pets or free up space.");
		return;
	}

	const delay = rollDelay(data.Upgrades.RollSpeed ?? 0, ownsPass(data, "FastRoll"));
	PlayerStateService.set(player, "NextRoll", now + delay);
	const luck = upgradeFactor("Luck", data.Upgrades.Luck ?? 0) * (ownsPass(data, "Luck") ? 2 : 1)
		* (data.BoostUntil.Luck > os.time() ? 2 : 1) * (state.ServerLuckUntil > os.time() ? ARENA.ServerLuckFactor : 1);
	const count = math.min(free, ownsPass(data, "MultiRoll") ? 3 : 1);
	const rolls: PetRecord[] = [];
	for (let i = 1; i <= count; i++) {
		const index = data.Rolls + i;
		rolls.push({
			Id: HttpService.GenerateGUID(false), PetId: rollSpecies(index, luck).Id,
			Variant: guaranteedVariant(index), Shiny: rollShiny(), Level: 1,
			Equipped: false, Locked: false, AcquiredAt: os.time(),
		});
	}
	const kept = PetService.grantRoll(player, rolls);
	PlayerDataService.increment(player, ["Rolls"], count);
	Network.fireClient("RollResult", player, rolls, kept);
}

function schedule(player: Player, scope: Connector) {
	const data = PlayerDataService.getData(player);
	const state = PlayerStateService.getState(player);
	if (!state || !data?.AutoRoll || !ownsPass(data, "AutoRoll")) return;
	scope.delay(math.max(0, state.NextRoll - Workspace.GetServerTimeNow()), () => {
		if (!data.AutoRoll || !ownsPass(data, "AutoRoll")) return;
		roll(player);
		if (scope.isConnected()) schedule(player, scope);
	});
}

let lifecycle = new Connector();
export const RollService: ServiceModule = {
	Id: "RollService",
	DependsOn: ["PetService", "PlayerStateService"],
	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		Network.onServer("Roll", roll);
		lifecycle.add(PlayerDataService.onChanged.connect((player, action) => {
			if (action.Path[0] !== "AutoRoll") return;
			const timer = timers.get(player);
			if (!timer) return;
			timer.dispose();
			const scheduleScope = lifecycle.child();
			timers.set(player, scheduleScope);
			schedule(player, scheduleScope);
		}));
	},
	PlayerAdded(player) {
		const scope = lifecycle.child();
		timers.set(player, scope);
		schedule(player, scope);
	},
	PlayerRemoving(player) {
		timers.get(player)?.dispose();
		timers.delete(player);
	},
	Destroy() {
		lifecycle.dispose();
		timers.clear();
	},
};
