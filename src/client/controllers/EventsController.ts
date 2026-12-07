// client/controllers/EventsController.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { Signal } from "shared/utils/Signal";

/** Client-side critical click notifications. */
export const EventsController: ServiceModule & {
	/** Крит-клик: сколько кликов он принёс. */
	onCrit: Signal<[amount: number]>;
} = {
	Id: "EventsController",

	onCrit: new Signal<[amount: number]>(),

	Init() {
		Network.onClient("CritClick", (amount) => this.onCrit.fire(amount));
	},

};
