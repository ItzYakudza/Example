// server/state/GlobalEvent.ts
// Текущее глобальное событие сервера (например, Golden Hour). Обычный модуль без жизненного цикла Bootstrap:
// ClicksService читает множитель, EventService его включает и выключает.

let eventName = "";
let multiplier = 1;
let endsAt = 0;

export interface GlobalEventInfo {
	Name: string;
	Multiplier: number;
	SecondsLeft: number;
}

export const GlobalEvent = {
	start(name: string, eventMultiplier: number, durationSeconds: number) {
		eventName = name;
		multiplier = eventMultiplier;
		endsAt = os.clock() + durationSeconds;
	},

	stop() {
		eventName = "";
		multiplier = 1;
		endsAt = 0;
	},

	/** Множитель кликов прямо сейчас (1, если события нет). */
	getMultiplier(): number {
		return os.clock() < endsAt ? multiplier : 1;
	},

	getInfo(): GlobalEventInfo | undefined {
		const left = endsAt - os.clock();
		if (left <= 0) return undefined;
		return { Name: eventName, Multiplier: multiplier, SecondsLeft: left };
	},
};
