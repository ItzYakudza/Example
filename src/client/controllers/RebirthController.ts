// client/controllers/RebirthController.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";

/** UI зовёт fireRebirth(count); сервер сам проверяет условия и присылает обновлённые данные. */
export const RebirthController: ServiceModule & {
	fireRebirth(count: number): void;
} = {
	Id: "RebirthController",

	fireRebirth(count: number) {
		Network.fireServer("Rebirth", count);
	},
};
