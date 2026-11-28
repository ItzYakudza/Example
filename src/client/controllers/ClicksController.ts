// client/controllers/ClicksController.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { Path } from "shared/utils/Path";

const CLICKS_PATH: Path = ["Clicks"];

/**
 * Client-side clicks API.
 * UI calls fireClick(); reads count from PlayerDataController / store.
 */
export const ClicksController: ServiceModule & {
	fireClick(): void;
	getClicks(): number;
} = {
	Id: "ClicksController",
	DependsOn: ["PlayerDataController"],

	Init() {},

	fireClick() {
		Network.fireServer("Click");
	},

	getClicks(): number {
		return PlayerDataController.get<number>(CLICKS_PATH) ?? 0;
	},
};