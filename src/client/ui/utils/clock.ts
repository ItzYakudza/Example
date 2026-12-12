import { cleanup, effect, source } from "@rbxts/vide";

/** Источник с unix-временем (os.time), обновляется раз в секунду. Вызывать внутри компонента. */
export function useClock(enabled?: () => boolean): () => number {
	const now = source(os.time());

	// Refresh immediately when an associated window opens.
	effect(() => {
		if (enabled === undefined || enabled()) now(os.time());
	});

	let alive = true;
	task.spawn(() => {
		while (alive) {
			task.wait(1);
			if (enabled === undefined || enabled()) now(os.time());
		}
	});
	cleanup(() => {
		alive = false;
	});

	return now;
}
