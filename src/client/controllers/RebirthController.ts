// client/controllers/RebirthController.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";

/** UI зовёт fireRebirth(); сервер сам проверяет условия и присылает обновлённые данные. */
export const RebirthController: ServiceModule & {
	fireRebirth(): void;
} = {
	Id: "RebirthController",

	fireRebirth() {
		Network.fireServer("Rebirth");
	},
};
