import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { DAILY_QUESTS, getQuestDefinition, QuestId } from "shared/config/Quests";
import type { QuestProgress } from "shared/data/PlayerData";
import { Network } from "shared/network/Network";
import type { QuestClaimResult } from "shared/network/Events";
import { PlayerDataService } from "server/services/PlayerDataService";
import { ownsPass, VIP_GEM_MULTIPLIER } from "shared/config/Monetization";

let lifecycle = new Connector();
const pendingProgress = new Map<Player, Partial<Record<QuestId, number>>>();
const scheduledPlayers = new Set<Player>();

function fail(message: string): QuestClaimResult {
	return { Success: false, Message: message };
}


function finishQuest(player: Player, questId: string): QuestClaimResult {
	const data = PlayerDataService.getData(player);
	if (!data) return fail("Your data is still loading.");
	const definition = getQuestDefinition(questId, data.Quests.Tiers[questId as QuestId] ?? 0);
	if (!definition) return fail("This quest is unavailable.");

	const progress = data.Quests;
	if (progress.Claimed[definition.Id]) return fail("You already claimed this reward.");
	if (progress[definition.Id] < definition.Target) return fail("Complete the quest first.");

	const claimed: QuestProgress = {
		...progress,
		[definition.Id]: 0,
		Tiers: { ...progress.Tiers, [definition.Id]: progress.Tiers[definition.Id] + 1 },
		Claimed: { ...progress.Claimed, [definition.Id]: false },
	};
	if (!PlayerDataService.set(player, ["Quests"], claimed)) return fail("Could not claim the reward. Try again.");

	const reward = math.floor(definition.Reward * (ownsPass(data, "VIP") ? VIP_GEM_MULTIPLIER : 1));
	if (!PlayerDataService.increment(player, ["Gems"], reward)) {
		PlayerDataService.set(player, ["Quests"], progress);
		return fail("Could not grant the reward. Try again.");
	}

	return { Success: true, Message: `Claimed ${reward} gems! Next quest unlocked!` };
}

export const QuestService: ServiceModule & {
	claim(player: Player, questId: string): QuestClaimResult;
	refresh(player: Player): boolean;
} = {
	Id: "QuestService",
	DependsOn: ["PlayerDataService"],

	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		Network.onServerInvoke("ClaimQuest", (player, questId) => this.claim(player, questId));
		lifecycle.add(PlayerDataService.onChanged.connect((player, action) => {
			const root = action.Path[0];
			let id: QuestId | undefined;
			let amount = action.Delta ?? 0;
			if (root === "Rolls") id = "Rolls";
			else if (root === "Kills") id = "Kills";
			else if (root === "Rebirths") id = "Rebirths";
			else if (root === "Levels") id = "Levels";
			else if (root === "CritCount") id = "Crits";
			else if (root === "Gems") id = amount >= 0 ? "Gems" : "SpendGems";
			else if (root === "Upgrades" && action.Path.size() >= 2 && typeIs(action.Value, "number")) {
				const previous = typeIs(action.OldValue, "number") ? action.OldValue : 0;
				if (action.Value <= previous) return;
				// One bought tree node is one purchase, even when it grants several upgrade levels.
				amount = 1;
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
				const updated: QuestProgress = { ...data.Quests, Claimed: { ...data.Quests.Claimed } };
				let changed = false;
				for (const quest of DAILY_QUESTS) {
					const amount = changes[quest.Id] ?? 0;
					const activeQuest = getQuestDefinition(quest.Id, updated.Tiers[quest.Id]);
					if (amount <= 0 || !activeQuest || updated[quest.Id] >= activeQuest.Target) continue;
					updated[quest.Id] = math.min(activeQuest.Target, updated[quest.Id] + amount);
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
		// Quest chains are permanent progression; they no longer reset at UTC midnight.
		return PlayerDataService.getData(player) !== undefined;
	},

	claim(player: Player, questId: string): QuestClaimResult {
		return finishQuest(player, questId);
	},
};
