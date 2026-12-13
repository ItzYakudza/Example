import { TweenService, Workspace } from "@rbxts/services";
import { WINDOW_MOTION } from "client/ui/components/WindowMotion";

const activeWindows = new Map<object, true>();
const originalFov = new Map<Camera, number>();
const activeTweens = new Map<Camera, Tween>();
let updateGeneration = 0;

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

/** Keeps modal camera zoom shared across all Window instances. */
export function setWindowOpen(token: object, isOpen: boolean) {
	if (isOpen) activeWindows.set(token, true);
	else activeWindows.delete(token);

	const generation = ++updateGeneration;
	task.defer(() => {
		if (generation !== updateGeneration) return;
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
