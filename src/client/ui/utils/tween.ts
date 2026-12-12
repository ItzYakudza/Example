import { TweenService } from "@rbxts/services";
import { cleanup, effect, source } from "@rbxts/vide";

/** Retargetable numeric UI transition backed by TweenService. */
export function tween(target: () => number, speed = 0.16, _damping = 0.7): [() => number] {
	const initial = target();
	const value = source(initial);
	const driver = new Instance("NumberValue");
	driver.Value = initial;

	let activeTween: Tween | undefined;
	let completedConnection: RBXScriptConnection | undefined;
	let current = initial;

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
		current = nextValue;
		value(nextValue);
	});

	effect(() => {
		const next = target();
		stop();
		const from = driver.Value;
		current = from;
		if (math.abs(next - from) < 0.0001) {
			driver.Value = next;
			current = next;
			value(next);
			return;
		}

		const duration = math.clamp(0.02 / math.max(speed, 0.001), 0.06, 0.45);
		const nextTween = TweenService.Create(
			driver,
			new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Value: next },
		);
		activeTween = nextTween;
		completedConnection = nextTween.Completed.Connect((state) => {
			if (activeTween !== nextTween) return;
			completedConnection?.Disconnect();
			completedConnection = undefined;
			activeTween = undefined;
			nextTween.Destroy();
			if (state === Enum.PlaybackState.Completed) {
				driver.Value = next;
				current = next;
				value(next);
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
