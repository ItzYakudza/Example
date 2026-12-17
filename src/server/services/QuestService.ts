import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { DAILY_QUESTS, getQuestDefinition, QuestId } from "shared/config/Quests";
import type { QuestProgress } from "shared/data/PlayerData";
import { Network } from "shared/network/Network";
import type { QuestClaimResult } from "shared/network/Events";
import { PlayerDataService } from "server/services/PlayerDataService";

const lifecycle = new Connector();
const pendingProgress = new Map<Player, Partial<Record<QuestId, number>>>();
const scheduledPlayers = new Set<Player>();

function currentDay(): number {
	return math.floor(os.time() / 86400);
}

function emptyProgress(day: number): QuestProgress {
	return {
		Day: day,
		Clicks: 0,
		Eggs: 0,
		Rebirths: 0,
		Spins: 0,
		Crits: 0,
		Gems: 0,
		Upgrades: 0,
		SpendGems: 0,
		Claimed: { Clicks: false, Eggs: false, Rebirths: false, Spins: false, Crits: false, Gems: false, Upgrades: false, SpendGems: false },
	};
}

function fail(message: string): QuestClaimResult {
	return { Success: false, Message: message };
}

export const QuestService: ServiceModule & {
	claim(player: Player, questId: string): QuestClaimResult;
	refresh(player: Player): boolean;
} = {
	Id: "QuestService",
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServerInvoke("ClaimQuest", (player, questId) => this.claim(player, questId));
		lifecycle.add(PlayerDataService.onChanged.connect((player, action) => {
			const root = action.Path[0];
			let id: QuestId | undefined;
			let amount = action.Delta ?? 0;
			if (root === "ClickCount") id = "Clicks";
			else if (root === "OpenedEggs") id = "Eggs";
			else if (root === "Rebirths") id = "Rebirths";
			else if (root === "SpinCount") id = "Spins";
			else if (root === "CritCount") id = "Crits";
			else if (root === "Gems") id = amount >= 0 ? "Gems" : "SpendGems";
			else if (root === "Upgrades" && action.Path.size() >= 2 && typeIs(action.Value, "number")) {
				const previous = typeIs(action.OldValue, "number") ? action.OldValue : 0;
				amount = action.Value - previous;
				id = "Upgrades";
			}
			if (!id || amount === 0) return;
			amount = math.abs(amount);
			const pending = pendingProgress.get(player) ?? {};
			pending[id] = (pending[id] ?? 0) + math.floor(amount);
			pendingProgress.set(player, pending);
			if (scheduledPlayers.has(player)) return;

			scheduledPlayers.add(player);
			lifecycle.delay(0.2, () => {
				scheduledPlayers.delete(player);
				const changes = pendingProgress.get(player);
				pendingProgress.delete(player);
				const data = PlayerDataService.getData(player);
				if (!changes || !data) return;
				if (data.Quests.Day !== currentDay()) {
					this.refresh(player);
					return;
				}

				const updated: QuestProgress = { ...data.Quests, Claimed: { ...data.Quests.Claimed } };
				let changed = false;
				for (const quest of DAILY_QUESTS) {
					const amount = changes[quest.Id] ?? 0;
					if (amount <= 0 || updated[quest.Id] >= quest.Target) continue;
					updated[quest.Id] = math.min(quest.Target, updated[quest.Id] + amount);
					changed = true;
				}
				if (changed) PlayerDataService.set(player, ["Quests"], updated);
			});
		}));
	},

	Destroy() {
		lifecycle.dispose();
	},

	PlayerAdded(player: Player) {
		this.refresh(player);
	},

	PlayerRemoving(player: Player) {
		pendingProgress.delete(player);
		scheduledPlayers.delete(player);
	},

	refresh(player: Player): boolean {
		const data = PlayerDataService.getData(player);
		if (!data) return false;
		if (data.Quests?.Day === currentDay()) return true;
		return PlayerDataService.set(player, ["Quests"], emptyProgress(currentDay()));
	},

	claim(player: Player, questId: string): QuestClaimResult {
		const definition = getQuestDefinition(questId);
		if (!definition) return fail("This quest is unavailable.");

		this.refresh(player);
		const data = PlayerDataService.getData(player);
		if (!data) return fail("Your data is still loading.");

		const progress = data.Quests;
		if (progress.Claimed[definition.Id]) return fail("You already claimed this reward.");
		if (progress[definition.Id] < definition.Target) return fail("Complete the quest first.");

		const claimed = {
			...progress,
			Claimed: { ...progress.Claimed, [definition.Id]: true },
		};
		if (!PlayerDataService.set(player, ["Quests"], claimed)) return fail("Could not claim the reward. Try again.");
		if (!PlayerDataService.increment(player, ["Gems"], definition.Reward)) {
			// Restore claimability if the reward could not be granted.
			PlayerDataService.set(player, ["Quests"], progress);
			return fail("Could not grant the reward. Try again.");
		}

		return { Success: true, Message: `Claimed ${definition.Reward} gems!` };
	},
};
