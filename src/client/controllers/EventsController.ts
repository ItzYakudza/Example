// client/controllers/EventsController.ts
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { Signal } from "shared/utils/Signal";

export interface GlobalEventState {
	Name: string;
	Multiplier: number;
	/** Когда событие закончится по часам клиента (os.clock). */
	EndsAt: number;
}

let current: GlobalEventState | undefined;

/** Серверные события для интерфейса: глобальное событие (Golden Hour) и крит-клики. */
export const EventsController: ServiceModule & {
	/** undefined: событие закончилось. */
	onGlobalEvent: Signal<[state: GlobalEventState | undefined]>;
	/** Крит-клик: сколько кликов он принёс. */
	onCrit: Signal<[amount: number]>;
	getEvent(): GlobalEventState | undefined;
} = {
	Id: "EventsController",

	onGlobalEvent: new Signal<[state: GlobalEventState | undefined]>(),
	onCrit: new Signal<[amount: number]>(),

	Init() {
		Network.onClient("GlobalEvent", (name, secondsLeft, multiplier) => {
			current =
				secondsLeft > 0 && name !== ""
					? { Name: name, Multiplier: multiplier, EndsAt: os.clock() + secondsLeft }
					: undefined;
			this.onGlobalEvent.fire(current);
		});

		Network.onClient("CritClick", (amount) => this.onCrit.fire(amount));
	},

	getEvent() {
		return current;
	},
};
