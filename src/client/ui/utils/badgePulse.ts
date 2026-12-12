import { TweenService } from "@rbxts/services";
import { cleanup } from "@rbxts/vide";

const PULSE_DURATION = 0.45;
const PULSE_INTERVAL = 1.6;
const PULSE_SCALE = 2.15;
const PULSE_TRANSPARENCY = 1;

/** Checks the badge and every GuiObject ancestor, not just its own Visible flag. */
function isEffectivelyVisible(frame: Frame): boolean {
	if (!frame.Parent) return false;
	let current: Instance | undefined = frame;
	while (current) {
		if (current.IsA("GuiObject") && !current.Visible) return false;
		current = current.Parent ?? undefined;
	}
	return true;
}

/** TweenService pulse that pauses cleanly while the badge is hidden. */
export function attachBadgePulse(frame: Frame) {
	const scale = new Instance("UIScale");
	scale.Name = "SharedPulseScale";
	scale.Scale = 1;
	scale.Parent = frame;

	let alive = true;
	let visible = false;
	let generation = 0;
	let scaleTween: Tween | undefined;
	let transparencyTween: Tween | undefined;
	let completedConnection: RBXScriptConnection | undefined;
	let delayThread: thread | undefined;
	const ancestorConnections: RBXScriptConnection[] = [];

	const stopTween = () => {
		completedConnection?.Disconnect();
		completedConnection = undefined;
		if (scaleTween) {
			scaleTween.Cancel();
			scaleTween.Destroy();
			scaleTween = undefined;
		}
		if (transparencyTween) {
			transparencyTween.Cancel();
			transparencyTween.Destroy();
			transparencyTween = undefined;
		}
	};

	const stopPulse = () => {
		generation++;
		if (delayThread) {
			task.cancel(delayThread);
			delayThread = undefined;
		}
		stopTween();
		scale.Scale = 1;
		frame.BackgroundTransparency = 1;
	};

	let refreshVisibility: () => void = () => undefined;
	const startPulse = () => {
		if (!alive || !visible) return;
		generation++;
		const token = generation;
		stopTween();
		scale.Scale = 1;
		frame.BackgroundTransparency = 0.48;

		const info = new TweenInfo(PULSE_DURATION, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
		const nextScaleTween = TweenService.Create(scale, info, { Scale: PULSE_SCALE });
		const nextTransparencyTween = TweenService.Create(frame, info, { BackgroundTransparency: PULSE_TRANSPARENCY });
		scaleTween = nextScaleTween;
		transparencyTween = nextTransparencyTween;
		completedConnection = nextScaleTween.Completed.Connect((state) => {
			if (token !== generation || state !== Enum.PlaybackState.Completed) return;
			completedConnection?.Disconnect();
			completedConnection = undefined;
			nextScaleTween.Destroy();
			nextTransparencyTween.Destroy();
			if (scaleTween === nextScaleTween) scaleTween = undefined;
			if (transparencyTween === nextTransparencyTween) transparencyTween = undefined;
			scale.Scale = 1;
			frame.BackgroundTransparency = 1;
			delayThread = task.delay(PULSE_INTERVAL - PULSE_DURATION, () => {
				delayThread = undefined;
				if (alive && visible && token === generation) startPulse();
			});
		});
		nextScaleTween.Play();
		nextTransparencyTween.Play();
	};

	refreshVisibility = () => {
		if (!alive) return;
		const nextVisible = isEffectivelyVisible(frame);
		if (nextVisible === visible) return;
		visible = nextVisible;
		if (visible) startPulse();
		else stopPulse();
	};

	const bindAncestors = () => {
		while (ancestorConnections.size() > 0) {
			ancestorConnections.pop()?.Disconnect();
		}
		let current: Instance | undefined = frame;
		while (current) {
			if (current.IsA("GuiObject")) {
				ancestorConnections.push(current.GetPropertyChangedSignal("Visible").Connect(() => refreshVisibility()));
			}
			current = current.Parent ?? undefined;
		}
	};

	const ancestryConnection = frame.AncestryChanged.Connect(() => {
		bindAncestors();
		refreshVisibility();
	});
	bindAncestors();
	refreshVisibility();

	cleanup(() => {
		alive = false;
		visible = false;
		stopPulse();
		ancestryConnection.Disconnect();
		while (ancestorConnections.size() > 0) {
			ancestorConnections.pop()?.Disconnect();
		}
	});
}
