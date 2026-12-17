import type { QuestProgress } from "shared/data/PlayerData";

export const DAILY_QUESTS = [
	{ Id: "Clicks", Title: "Click 2,500 times", Description: "Use manual or auto clicks to reach the target.", Target: 2500, Reward: 35 },
	{ Id: "Eggs", Title: "Open 10 eggs", Description: "Hatch eggs in the world or from the Gem Shop.", Target: 10, Reward: 50 },
	{ Id: "Rebirths", Title: "Perform 1 rebirth", Description: "Reset your clicks and earn a Rebirth.", Target: 1, Reward: 100 },
	{ Id: "Spins", Title: "Spin the Lucky Wheel 3 times", Description: "Use free spins or spend Gems on extra spins.", Target: 3, Reward: 40 },
	{ Id: "Crits", Title: "Land 10 critical clicks", Description: "Critical clicks count automatically.", Target: 10, Reward: 45 },
	{ Id: "Gems", Title: "Earn 250 Gems", Description: "Collect Gems from clicks, rewards and other activities.", Target: 250, Reward: 60 },
	{ Id: "Upgrades", Title: "Purchase 3 upgrades", Description: "Improve your stats in the Upgrade Tree.", Target: 3, Reward: 55 },
	{ Id: "SpendGems", Title: "Spend 500 Gems", Description: "Purchase upgrades or spin the Lucky Wheel.", Target: 500, Reward: 45 },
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
