import { Network } from "shared/network/Network";
import type { QuestClaimResult } from "shared/network/Events";
import { ServiceModule } from "shared/Bootstrap";

export const QuestController: ServiceModule & {
	claim(questId: string): QuestClaimResult;
} = {
	Id: "QuestController",

	claim(questId: string): QuestClaimResult {
		return Network.invokeServer("ClaimQuest", questId) ?? {
			Success: false,
			Message: "Too fast, try again in a moment.",
		};
	},
};
