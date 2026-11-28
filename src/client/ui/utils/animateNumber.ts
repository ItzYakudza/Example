import { RunService } from "@rbxts/services";

/**
 * Duration from real click values (old → new), not a fixed units/sec table.
 */
export function durationForClicks(from: number, to: number): number {
	const delta = math.abs(to - from);
	if (delta === 0) return 0;
	if (delta <= 1) return 0.05;

	const current = math.max(math.abs(from), math.abs(to), 1);

	// Bigger totals → higher units/sec (log so 10 vs 1e6 isn't insane)
	const unitsPerSecond = 45 + math.log(current + 1) * 12;

	const byAbsolute = delta / unitsPerSecond;

	const relative = delta / current;
	const byRelative = relative * 1.25;

	const blended = byAbsolute * 0.75 + byRelative * 0.25;

	return math.clamp(blended, 0.05, 2);
}

export function animateNumber(
	from: number,
	to: number,
	onUpdate: (value: number) => void,
	onComplete?: () => void,
): () => void {
	const duration = durationForClicks(from, to);

	if (from === to || duration <= 0) {
		onUpdate(to);
		onComplete?.();
		return () => {};
	}

	let cancelled = false;
	const start = os.clock();
	const delta = to - from;

	const conn = RunService.Heartbeat.Connect(() => {
		if (cancelled) return;

		const t = math.clamp((os.clock() - start) / duration, 0, 1);
		const eased = 1 - (1 - t) * (1 - t);
		const current = from + delta * eased;

		if (t >= 1) {
			onUpdate(to);
			conn.Disconnect();
			onComplete?.();
		} else {
			onUpdate(math.floor(current + (delta > 0 ? 0 : 1e-6)));
		}
	});

	return () => {
		cancelled = true;
		conn.Disconnect();
	};
}