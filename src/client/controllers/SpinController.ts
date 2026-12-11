// client/controllers/SpinController.ts
import { Network } from "shared/network/Network";
import { SpinResult } from "shared/network/Events";
import { ServiceModule } from "shared/Bootstrap";

export const SpinController: ServiceModule & {
	/** Ждёт ответ сервера (yield). При Success приз уже выбран, сервер выдаст его после анимации. */
	spin(): SpinResult;
} = {
	Id: "SpinController",

	spin(): SpinResult {
		const result = Network.invokeServer("Spin");
		return result ?? { Success: false, Message: "Too fast, try again in a moment", PrizeIndex: 0 };
	},
};
