// client/controllers/DailyController.ts
import { Network } from "shared/network/Network";
import { DailyResult } from "shared/network/Events";
import { ServiceModule } from "shared/Bootstrap";

export const DailyController: ServiceModule & {
	/** Ждёт ответ сервера (yield). */
	claim(): DailyResult;
} = {
	Id: "DailyController",

	claim(): DailyResult {
		const result = Network.invokeServer("ClaimDaily");
		return result ?? { Success: false, Message: "Too fast, try again in a moment" };
	},
};
