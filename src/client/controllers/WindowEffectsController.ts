import { Lighting, Players, TweenService, Workspace } from "@rbxts/services";
import { WINDOW_MOTION } from "client/ui/components/WindowMotion";

const BACKDROP_TRANSPARENCY = 0.5;
const BLUR_SIZE = 12;

const activeWindows = new Map<object, true>();
const originalFov = new Map<Camera, number>();
const activeTweens = new Map<Camera, Tween>();
let updateGeneration = 0;

let backdropGui: ScreenGui | undefined;
let backdropFrame: Frame | undefined;
let blurEffect: BlurEffect | undefined;
let backdropShown = false;
let backdropTween: Tween | undefined;
let blurTween: Tween | undefined;

function tweenFov(camera: Camera, target: number, onComplete?: () => void) {
	activeTweens.get(camera)?.Cancel();

	const tween = TweenService.Create(
		camera,
		new TweenInfo(WINDOW_MOTION.cameraDuration, Enum.EasingStyle.Quart, Enum.EasingDirection.Out),
		{ FieldOfView: target },
	);
	activeTweens.set(camera, tween);

	const connection = tween.Completed.Connect((state) => {
		connection.Disconnect();
		if (activeTweens.get(camera) !== tween) return;
		activeTweens.delete(camera);
		if (state === Enum.PlaybackState.Completed) onComplete?.();
	});
	tween.Play();
}

/** Dark dimmer that sits below every game UI layer (DisplayOrder -1). */
function ensureBackdrop(): Frame | undefined {
	if (backdropFrame && backdropGui && backdropGui.Parent) return backdropFrame;
	const playerGui = Players.LocalPlayer.FindFirstChildOfClass("PlayerGui");
	if (!playerGui) return undefined;

	const gui = new Instance("ScreenGui");
	gui.Name = "WindowBackdrop";
	gui.ResetOnSpawn = false;
	gui.IgnoreGuiInset = true;
	gui.DisplayOrder = -1;
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;

	const frame = new Instance("Frame");
	frame.Name = "Dim";
	frame.Size = UDim2.fromScale(1, 1);
	frame.BackgroundColor3 = Color3.fromRGB(0, 0, 0);
	frame.BackgroundTransparency = 1;
	frame.BorderSizePixel = 0;
	frame.Active = false;
	frame.Visible = false;
	frame.Parent = gui;
	gui.Parent = playerGui;

	backdropGui = gui;
	backdropFrame = frame;
	return frame;
}

function ensureBlur(): BlurEffect {
	if (blurEffect && blurEffect.Parent) return blurEffect;
	const blur = new Instance("BlurEffect");
	blur.Name = "WindowBlur";
	blur.Size = 0;
	blur.Enabled = false;
	blur.Parent = Lighting;
	blurEffect = blur;
	return blur;
}

/** Fades the dimmer and the Lighting blur together; shared by all Window instances. */
function setBackdrop(show: boolean) {
	if (backdropShown === show) return;
	const frame = ensureBackdrop();
	if (!frame) return;
	backdropShown = show;
	const blur = ensureBlur();

	backdropTween?.Cancel();
	blurTween?.Cancel();

	const info = new TweenInfo(
		show ? WINDOW_MOTION.backdropOpenDuration : WINDOW_MOTION.backdropCloseDuration,
		Enum.EasingStyle.Quad,
		Enum.EasingDirection.Out,
	);
	if (show) {
		frame.Visible = true;
		blur.Enabled = true;
	}

	const dimTween = TweenService.Create(frame, info, {
		BackgroundTransparency: show ? BACKDROP_TRANSPARENCY : 1,
	});
	const nextBlurTween = TweenService.Create(blur, info, { Size: show ? BLUR_SIZE : 0 });
	backdropTween = dimTween;
	blurTween = nextBlurTween;

	const connection = dimTween.Completed.Connect((state) => {
		connection.Disconnect();
		if (state !== Enum.PlaybackState.Completed) return;
		if (backdropTween !== dimTween || backdropShown) return;
		frame.Visible = false;
		blur.Enabled = false;
	});
	dimTween.Play();
	nextBlurTween.Play();
}

/** Keeps modal camera zoom, dimmer and blur shared across all Window instances. */
export function setWindowOpen(token: object, isOpen: boolean) {
	if (isOpen) activeWindows.set(token, true);
	else activeWindows.delete(token);

	const generation = ++updateGeneration;
	task.defer(() => {
		if (generation !== updateGeneration) return;

		// Deferred + generation-checked: an instant window swap (close A, open B in one frame) never flickers the backdrop.
		setBackdrop(activeWindows.size() > 0);

		const camera = Workspace.CurrentCamera;
		if (!camera) return;

		if (activeWindows.size() > 0) {
			if (!originalFov.has(camera)) originalFov.set(camera, camera.FieldOfView);
			const baseFov = originalFov.get(camera)!;
			tweenFov(camera, math.max(30, baseFov - 6));
			return;
		}

		const baseFov = originalFov.get(camera);
		if (baseFov === undefined) return;
		tweenFov(camera, baseFov, () => {
			if (activeWindows.size() === 0 && originalFov.get(camera) === baseFov) {
				originalFov.delete(camera);
			}
		});
	});
}