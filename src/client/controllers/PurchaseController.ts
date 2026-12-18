import type { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import type { GamePassId } from "shared/config/Monetization";

export const PurchaseController: ServiceModule & { unlockPerk(id: GamePassId): void } = {
	Id: "PurchaseController",
	unlockPerk(id) {
		Network.fireServer("UnlockPerk", id);
	},
};
