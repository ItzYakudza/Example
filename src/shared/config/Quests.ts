import type { QuestProgress } from "shared/data/PlayerData";

export const DAILY_QUESTS = [
	{ Id: "Rolls", Title: "Roll 10 pets", Description: "Manual and automatic rolls both count.", Target: 10, Reward: 5 },
	{ Id: "Kills", Title: "Defeat 15 enemies", Description: "Your team fights while you roll.", Target: 15, Reward: 5 },
	{ Id: "Rebirths", Title: "Perform 1 rebirth", Description: "Clear the target wave and claim a Token.", Target: 1, Reward: 25 },
	{ Id: "Levels", Title: "Train 3 levels", Description: "Spend Shards to level up your fighters.", Target: 3, Reward: 8 },
	{ Id: "Crits", Title: "Land 5 critical hits", Description: "Critical hits count automatically.", Target: 5, Reward: 8 },
	{ Id: "Gems", Title: "Earn 50 Gems", Description: "Collect Gems from milestones and rebirths.", Target: 50, Reward: 10 },
	{ Id: "Upgrades", Title: "Purchase 1 upgrade", Description: "Improve your stats in the Upgrade Tree.", Target: 1, Reward: 12 },
	{ Id: "SpendGems", Title: "Spend 25 Gems", Description: "Invest in permanent bonuses in the upgrade tree.", Target: 25, Reward: 10 },
] as const;

export const QUEST_TARGET_GROWTH = 1.2;
export const QUEST_REWARD_GROWTH = 1.15;

export type QuestId = (typeof DAILY_QUESTS)[number]["Id"];
export type DailyQuestDefinition = { Id: QuestId; Title: string; Description: string; Target: number; Reward: number };

export function getQuestDefinition(id: string, tier = 0): DailyQuestDefinition | undefined {
	const quest = DAILY_QUESTS.find(entry => entry.Id === id);
	if (!quest) return undefined;
	const safeTier = math.max(0, math.floor(tier));
	const target = math.max(1, math.ceil(quest.Target * math.pow(QUEST_TARGET_GROWTH, safeTier)));
	const reward = math.max(1, math.ceil(quest.Reward * math.pow(QUEST_REWARD_GROWTH, safeTier)));
	const [title] = string.gsub(quest.Title, "%d[%d,]*", tostring(target), 1);
	return { ...quest, Title: title, Target: target, Reward: reward };
}

export function questProgressValue(progress: QuestProgress, id: QuestId): number {
	return progress[id];
}

export function questIsComplete(progress: QuestProgress, id: QuestId): boolean {
	const quest = getQuestDefinition(id, progress.Tiers[id]);
	return quest !== undefined && progress[id] >= quest.Target;
}
