import { RunService } from "@rbxts/services";
import { cleanup, effect, source } from "@rbxts/vide";

/** Reactive numeric animation. Retargeting continues from the current value without helper Instances. */
export function tween(target: () => number, speed = 0.16, _damping = 0.7): [() => number] {
	let current = target();
	const value = source(current);
	let connection: RBXScriptConnection | undefined;
	const stop = () => {
		connection?.Disconnect();
		connection = undefined;
	};
	effect(() => {
		const targetValue = target();
		stop();
		const from = current;
		if (math.abs(targetValue - from) < 0.0001) {
			current = targetValue;
			value(current);
			return;
		}
		const duration = math.clamp(0.02 / math.max(speed, 0.001), 0.06, 0.45);
		const startedAt = os.clock();
		connection = RunService.RenderStepped.Connect(() => {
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
