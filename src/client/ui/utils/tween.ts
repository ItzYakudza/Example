import { cleanup, effect, source } from "@rbxts/vide";
import { onFrame } from "client/ui/utils/frameLoop";

/**
 * Reactive numeric animation. Duration is measured in seconds and retargeting continues
 * from the current value. The optional damping argument remains for backwards compatibility.
 */
export function tween(target: () => number, duration = 0.16, _damping?: number): [() => number] {
	let current = target();
	const value = source(current);
	let stopFrame: (() => void) | undefined;

	const stop = () => {
		stopFrame?.();
		stopFrame = undefined;
	};

	effect(() => {
		const targetValue = target();
		stop();
		const from = current;
		if (duration <= 0 || math.abs(targetValue - from) < 0.0001) {
			current = targetValue;
			value(current);
			return;
		}

		const startedAt = os.clock();
		stopFrame = onFrame(() => {
			const alpha = math.clamp((os.clock() - startedAt) / duration, 0, 1);
			const eased = 1 - math.pow(1 - alpha, 2);
			current = from + (targetValue - from) * eased;
			value(current);
			if (alpha >= 1) {
				current = targetValue;
				value(current);
				stop();
			}
		});
	});

	cleanup(stop);
	return [value];
}
