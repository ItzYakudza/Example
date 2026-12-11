// client/controllers/CodesController.ts
import { Network } from "shared/network/Network";
import { RedeemResult } from "shared/network/Events";
import { ServiceModule } from "shared/Bootstrap";

export const CodesController: ServiceModule & {
	/** Ждёт ответ сервера (yield). Сообщение для игрока лежит в Message. */
	redeem(code: string): RedeemResult;
} = {
	Id: "CodesController",

	redeem(code: string): RedeemResult {
		const result = Network.invokeServer("RedeemCode", code);
		return result ?? { Success: false, Message: "Too fast, try again in a moment" };
	},
};
