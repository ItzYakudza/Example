import { cleanup, source } from "@rbxts/vide";

/** Источник с unix-временем (os.time), обновляется раз в секунду. Вызывать внутри компонента. */
export function useClock(): () => number {
	const now = source(os.time());

	let alive = true;
	task.spawn(() => {
		while (alive) {
			task.wait(1);
			now(os.time());
		}
	});
	cleanup(() => {
		alive = false;
	});

	return now;
}
