// client/controllers/RebirthController.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";

/** UI зовёт fireRebirth(count); сервер сам проверяет условия и присылает обновлённые данные. */
export const RebirthController: ServiceModule & {
	fireRebirth(count: number): void;
	setAutoRebirth(enabled: boolean): void;
	setAutoRebirthOrder(descending: boolean): void;
	setAutoRebirthCount(count: number): void;
} = {
	Id: "RebirthController",

	fireRebirth(count: number) {
		Network.fireServer("Rebirth", count);
	},

	setAutoRebirth(enabled: boolean) {
		Network.fireServer("SetAutoRebirth", enabled);
	},

	setAutoRebirthOrder(descending: boolean) {
		Network.fireServer("SetAutoRebirthOrder", descending);
	},

	setAutoRebirthCount(count: number) {
		Network.fireServer("SetAutoRebirthCount", count);
	},
};
