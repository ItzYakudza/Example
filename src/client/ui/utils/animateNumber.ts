import { TweenService } from "@rbxts/services";

const DEFAULT_OMEGA = 5;
const MIN_DURATION = 0.14;
const MAX_DURATION = 0.75;

export interface NumberCounter {
	set(target: number, instant?: boolean): void;
	get(): number;
	destroy(): void;
}

/** Smooth retargetable counter animated by TweenService instead of a frame subscription. */
export function createCounter(
	initial: number,
	onUpdate: (value: number) => void,
	omega: number = DEFAULT_OMEGA,
): NumberCounter {
	let value = initial;
	let target = initial;
	let lastShown = initial;
	let activeTween: Tween | undefined;
	let completedConnection: RBXScriptConnection | undefined;
	let destroyed = false;

	const driver = new Instance("NumberValue");
	driver.Value = initial;

	const show = () => {
		const rounded = math.floor(value + 0.5);
		if (rounded !== lastShown) {
			lastShown = rounded;
			onUpdate(rounded);
		}
	};

	const stop = () => {
		completedConnection?.Disconnect();
		completedConnection = undefined;
		if (activeTween) {
			activeTween.Cancel();
			activeTween.Destroy();
			activeTween = undefined;
		}
	};

	const changedConnection = driver.Changed.Connect((nextValue) => {
		value = nextValue;
		show();
	});

	const set = (newTarget: number, instant?: boolean) => {
		if (destroyed) return;
		target = newTarget;
		stop();

		if (instant === true || value === target) {
			driver.Value = target;
			value = target;
			lastShown = math.floor(value + 0.5) - 1;
			show();
			return;
		}

		const distance = math.abs(target - value);
		const duration = math.clamp(math.log(1 + distance) / math.max(omega, 1), MIN_DURATION, MAX_DURATION);
		const nextTween = TweenService.Create(
			driver,
			new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Value: target },
		);
		activeTween = nextTween;
		completedConnection = nextTween.Completed.Connect((state) => {
			if (activeTween !== nextTween) return;
			completedConnection?.Disconnect();
			completedConnection = undefined;
			activeTween = undefined;
			nextTween.Destroy();
			if (state === Enum.PlaybackState.Completed) {
				driver.Value = target;
				value = target;
				show();
			}
		});
		nextTween.Play();
	};

	return {
		set(newTarget: number, instant?: boolean) { set(newTarget, instant); },
		get() { return value; },
		destroy() {
			if (destroyed) return;
			destroyed = true;
			stop();
			changedConnection.Disconnect();
			driver.Destroy();
		},
	};
}
