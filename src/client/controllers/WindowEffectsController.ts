import { Lighting, Players, TweenService, Workspace } from "@rbxts/services";
import { Connector } from "shared/Connector";
import { WINDOW_MOTION } from "client/ui/components/WindowMotion";

const BACKDROP_TRANSPARENCY = 0.5;
const BLUR_SIZE = 12;

interface ActiveTween {
	Scope: Connector;
	Tween: Tween;
}

const lifecycle = new Connector();
const activeWindows = new Map<object, true>();
const originalFov = new Map<Camera, number>();
const activeTweens = new Map<Camera, ActiveTween>();

let updateGeneration = 0;
let lastCamera = Workspace.CurrentCamera;
let pendingUpdate: (() => void) | undefined;

let backdropGui: ScreenGui | undefined;
let backdropFrame: Frame | undefined;
let blurEffect: BlurEffect | undefined;
let backdropShown = false;
let backdropScope: Connector | undefined;

function tweenFov(camera: Camera, target: number, onComplete?: () => void) {
	activeTweens.get(camera)?.Scope.dispose();

	const scope = lifecycle.child();
	const tween = TweenService.Create(
		camera,
		new TweenInfo(WINDOW_MOTION.cameraDuration, Enum.EasingStyle.Quart, Enum.EasingDirection.Out),
		{ FieldOfView: target },
	);
	activeTweens.set(camera, { Scope: scope, Tween: tween });
	scope.ownTween(tween);
	scope.connect(tween.Completed, state => {
		if (activeTweens.get(camera)?.Tween === tween) activeTweens.delete(camera);
		if (state === Enum.PlaybackState.Completed) onComplete?.();
		task.defer(() => scope.dispose());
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

/** Fades the dimmer and blur together. Replaced tweens are disposed immediately. */
function setBackdrop(show: boolean) {
	if (backdropShown === show) return;
	const frame = ensureBackdrop();
	if (!frame) return;

	backdropShown = show;
	const blur = ensureBlur();
	backdropScope?.dispose();
	const scope = lifecycle.child();
	backdropScope = scope;

	if (show) {
		frame.Visible = true;
		blur.Enabled = true;
	}

	const info = new TweenInfo(
		show ? WINDOW_MOTION.backdropOpenDuration : WINDOW_MOTION.backdropCloseDuration,
		Enum.EasingStyle.Quad,
		Enum.EasingDirection.Out,
	);
	const dimTween = TweenService.Create(frame, info, {
		BackgroundTransparency: show ? BACKDROP_TRANSPARENCY : 1,
	});
	const blurTween = TweenService.Create(blur, info, { Size: show ? BLUR_SIZE : 0 });
	scope.ownTween(dimTween);
	scope.ownTween(blurTween);
	scope.connect(dimTween.Completed, state => {
		if (state === Enum.PlaybackState.Completed && backdropScope === scope && !backdropShown) {
			frame.Visible = false;
			blur.Enabled = false;
		}
		task.defer(() => {
			if (backdropScope === scope) backdropScope = undefined;
			scope.dispose();
		});
	});
	dimTween.Play();
	blurTween.Play();
}

/** Keeps modal camera zoom, dimmer and blur shared across all Window instances. */
export function setWindowOpen(token: object, isOpen: boolean) {
	if (isOpen) activeWindows.set(token, true);
	else activeWindows.delete(token);

	const generation = ++updateGeneration;
	pendingUpdate?.();
	pendingUpdate = lifecycle.delay(0, () => {
		pendingUpdate = undefined;
		if (generation !== updateGeneration) return;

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

lifecycle.connect(Workspace.GetPropertyChangedSignal("CurrentCamera"), () => {
	if (lastCamera) {
		activeTweens.get(lastCamera)?.Scope.dispose();
		activeTweens.delete(lastCamera);
		originalFov.delete(lastCamera);
	}
	lastCamera = Workspace.CurrentCamera;
	if (lastCamera && activeWindows.size() > 0) {
		const baseFov = lastCamera.FieldOfView;
		originalFov.set(lastCamera, baseFov);
		tweenFov(lastCamera, math.max(30, baseFov - 6));
	}
});
