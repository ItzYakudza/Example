import { cleanup, effect, source } from "@rbxts/vide";

const sharedNow = source(os.time());
let activeUsers = 0;
let ticker: thread | undefined;

function startTicker() {
	if (ticker !== undefined) return;
	ticker = task.spawn(() => {
		while (activeUsers > 0) {
			task.wait(1);
			if (activeUsers > 0) sharedNow(os.time());
		}
		ticker = undefined;
	});
}

function releaseUser() {
	activeUsers = math.max(0, activeUsers - 1);
	if (activeUsers === 0 && ticker !== undefined) {
		task.cancel(ticker);
		ticker = undefined;
	}
}

/** Shared unix clock. The single ticker runs only while at least one consumer is active. */
export function useClock(enabled?: () => boolean): () => number {
	const now = source(os.time());
	let active = false;
	effect(() => {
		const shouldRun = enabled === undefined || enabled();
		if (shouldRun && !active) {
			active = true;
			activeUsers++;
			now(os.time());
			startTicker();
		} else if (!shouldRun && active) {
			active = false;
			releaseUser();
		}
	});
	effect(() => {
		const timestamp = sharedNow();
		if (active) now(timestamp);
	});
	cleanup(() => {
		if (active) {
			active = false;
			releaseUser();
		}
	});
	return now;
}
