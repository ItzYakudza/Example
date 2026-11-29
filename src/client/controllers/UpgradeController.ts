// client/controllers/UpgradeController.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";

/** UI просит купить апгрейд или переключить автокликер; сервер проверяет и присылает обновлённые данные. */
export const UpgradeController: ServiceModule & {
	buy(id: string): void;
	setAutoClick(enabled: boolean): void;
} = {
	Id: "UpgradeController",

	buy(id: string) {
		Network.fireServer("BuyUpgrade", id);
	},

	setAutoClick(enabled: boolean) {
		Network.fireServer("SetAutoClick", enabled);
	},
};
