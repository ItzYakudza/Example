import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { DAILY_QUESTS, getQuestDefinition, QuestId } from "shared/config/Quests";
import type { QuestProgress } from "shared/data/PlayerData";
import { Network } from "shared/network/Network";
import type { QuestClaimResult } from "shared/network/Events";
import { PlayerDataService } from "server/services/PlayerDataService";

const lifecycle = new Connector();

function currentDay(): number {
	return math.floor(os.time() / 86400);
}

function emptyProgress(day: number): QuestProgress {
	return {
		Day: day,
		Clicks: 0,
		Eggs: 0,
		Rebirths: 0,
		Claimed: { Clicks: false, Eggs: false, Rebirths: false },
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
			if (root !== "ClickCount" && root !== "OpenedEggs" && root !== "Rebirths") return;
			const delta = action.Delta ?? 0;
			if (delta <= 0) return;

			const data = PlayerDataService.getData(player);
			if (!data) return;
			const progress = data.Quests;
			if (progress.Day !== currentDay()) {
				this.refresh(player);
				return;
			}

			const id: QuestId | undefined = root === "ClickCount"
				? "Clicks"
				: root === "OpenedEggs"
					? "Eggs"
					: "Rebirths";
			const definition = id ? getQuestDefinition(id) : undefined;
			if (!id || !definition || progress[id] >= definition.Target) return;

			const nextProgress = math.min(definition.Target, progress[id] + math.floor(delta));
			PlayerDataService.set(player, ["Quests"], { ...progress, [id]: nextProgress });
		}));
	},

	Destroy() {
		lifecycle.dispose();
	},

	PlayerAdded(player: Player) {
		this.refresh(player);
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
