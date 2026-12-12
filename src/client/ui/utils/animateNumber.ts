import { RunService } from "@rbxts/services";

const DEFAULT_OMEGA = 5;
const MIN_DURATION = 0.14;
const MAX_DURATION = 0.75;

export interface NumberCounter {
	set(target: number, instant?: boolean): void;
	get(): number;
	destroy(): void;
}

/** Smooth retargetable counter; its current value lives in a normal number variable. */
export function createCounter(
	initial: number,
	onUpdate: (value: number) => void,
	omega: number = DEFAULT_OMEGA,
): NumberCounter {
	let value = initial;
	let target = initial;
	let lastShown = initial;
	let connection: RBXScriptConnection | undefined;
	let destroyed = false;
	const show = () => {
		const rounded = math.floor(value + 0.5);
		if (rounded !== lastShown) {
			lastShown = rounded;
			onUpdate(rounded);
		}
	};
	const stop = () => {
		connection?.Disconnect();
		connection = undefined;
	};
	const set = (newTarget: number, instant?: boolean) => {
		if (destroyed) return;
		target = newTarget;
		stop();
		if (instant === true || value === target) {
			value = target;
			lastShown = math.floor(value + 0.5) - 1;
			show();
			return;
		}
		const from = value;
		const distance = math.abs(target - value);
		const duration = math.clamp(math.log(1 + distance) / math.max(omega, 1), MIN_DURATION, MAX_DURATION);
		const startedAt = os.clock();
		connection = RunService.RenderStepped.Connect(() => {
			const alpha = math.clamp((os.clock() - startedAt) / duration, 0, 1);
			const eased = 1 - math.pow(1 - alpha, 3);
			value = from + (target - from) * eased;
			show();
			if (alpha >= 1) {
				value = target;
				show();
				stop();
			}
		});
	};
	return {
		set(newTarget: number, instant?: boolean) { set(newTarget, instant); },
		get() { return value; },
		destroy() {
			if (destroyed) return;
			destroyed = true;
			stop();
		},
	};
}
