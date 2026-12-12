import { TweenService } from "@rbxts/services";
import { cleanup, effect, source } from "@rbxts/vide";

/** Retargetable numeric UI transition backed by TweenService. */
export function tween(target: () => number, duration = 0.16, _damping = 0.7): [() => number] {
	const initial = target();
	const value = source(initial);
	const driver = new Instance("NumberValue");
	driver.Value = initial;

	let activeTween: Tween | undefined;
	let completedConnection: RBXScriptConnection | undefined;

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
		value(nextValue);
	});

	effect(() => {
		const targetValue = target();
		stop();
		const from = driver.Value;
		if (math.abs(targetValue - from) < 0.0001) {
			driver.Value = targetValue;
			value(targetValue);
			return;
		}

		const transitionDuration = math.clamp(duration, 0.06, 0.45);
		const nextTween = TweenService.Create(
			driver,
			new TweenInfo(transitionDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Value: targetValue },
		);
		activeTween = nextTween;
		completedConnection = nextTween.Completed.Connect((state) => {
			if (activeTween !== nextTween) return;
			completedConnection?.Disconnect();
			completedConnection = undefined;
			activeTween = undefined;
			nextTween.Destroy();
			if (state === Enum.PlaybackState.Completed) {
				driver.Value = targetValue;
				value(targetValue);
			}
		});
		nextTween.Play();
	});

	cleanup(() => {
		stop();
		changedConnection.Disconnect();
		driver.Destroy();
	});

	return [value];
}
