import type { QuestProgress } from "shared/data/PlayerData";

export const DAILY_QUESTS = [
	{ Id: "Clicks", Title: "Click 1,000 times", Description: "Earn progress with manual and auto clicks.", Target: 1000, Reward: 25 },
	{ Id: "Eggs", Title: "Open 5 eggs", Description: "Hatch any eggs in the world or Gem Shop.", Target: 5, Reward: 50 },
	{ Id: "Rebirths", Title: "Perform 1 rebirth", Description: "Complete a rebirth to finish this quest.", Target: 1, Reward: 100 },
] as const;

export type QuestId = (typeof DAILY_QUESTS)[number]["Id"];
export type DailyQuestDefinition = (typeof DAILY_QUESTS)[number];

export function getQuestDefinition(id: string): DailyQuestDefinition | undefined {
	return DAILY_QUESTS.find(quest => quest.Id === id);
}

export function questProgressValue(progress: QuestProgress, id: QuestId): number {
	return progress[id];
}

export function questIsComplete(progress: QuestProgress, id: QuestId): boolean {
	const quest = getQuestDefinition(id);
	return quest !== undefined && progress[id] >= quest.Target;
}
