import { ARENA } from "./Arena";
import type { PlayerData } from "shared/data/PlayerData";

export interface TutorialContext {
	RebirthPanelOpen: boolean;
	UpgradeTreeOpen: boolean;
}

export interface TutorialStepDefinition {
	Id: string;
	Target: string;
	Title: string;
	Tip: string;
	ClosePanel?: "rebirth" | "stats" | "upgrades" | "codes" | "daily" | "pets" | "admin";
	CompleteWhen: (data: PlayerData, context: TutorialContext) => boolean;
}

export const TUTORIAL_STEPS: readonly TutorialStepDefinition[] = [
	{
		Id: "FirstRoll", Target: "RollButton", Title: "BUILD YOUR TEAM",
		Tip: "Your Bunny is fighting. Roll twice to fill your team. Stronger pets equip automatically.",
		CompleteWhen: data => data.Rolls >= 2,
	},
	{
		Id: "Strike", Target: "Strike", Title: "HELP YOUR TEAM",
		Tip: `Strike every ${ARENA.StrikeCooldown} seconds. Defeat enemies for Shards, then train your pets below.`,
		CompleteWhen: data => data.Kills > 0,
	},
];
