// client/controllers/EventsController.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { Signal } from "shared/utils/Signal";

/** Client-side click feedback notifications. */
export const EventsController: ServiceModule & {
	/** Крит-клик: сколько кликов он принёс. */
	onCrit: Signal<[amount: number]>;
	onClickPopup: Signal<[amount: number, auto: boolean, crit: boolean]>;
} = {
	Id: "EventsController",

	onCrit: new Signal<[amount: number]>(),
	onClickPopup: new Signal<[amount: number, auto: boolean, crit: boolean]>(),

	Init() {
		Network.onClient("CritClick", (amount) => this.onCrit.fire(amount));
		Network.onClient("ClickPopup", (amount, auto, crit) => this.onClickPopup.fire(amount, auto, crit));
	},

	Destroy() {
		this.onCrit.clear();
		this.onClickPopup.clear();
	},

};
