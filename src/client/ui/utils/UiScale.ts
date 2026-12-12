import { create, cleanup, source } from "@rbxts/vide";
import { Workspace } from "@rbxts/services";

/** Design canvas — everything in Offset is authored for this size */
export const DESIGN_WIDTH = 1920;
export const DESIGN_HEIGHT = 1080;

export type ScaleMode = "contain" | "cover" | "width" | "height";

export interface UiScaleOptions {
	mode?: ScaleMode;
	min?: number;
	max?: number;
}

export function computeUiScale(viewport: Vector2, options: UiScaleOptions = {}): number {
	const mode = options.mode ?? "contain";
	const sx = viewport.X / DESIGN_WIDTH;
	const sy = viewport.Y / DESIGN_HEIGHT;

	let scale: number;
	if (mode === "width") scale = sx;
	else if (mode === "height") scale = sy;
	else if (mode === "cover") scale = math.max(sx, sy);
	else scale = math.min(sx, sy);

	if (options.min !== undefined) scale = math.max(scale, options.min);
	if (options.max !== undefined) scale = math.min(scale, options.max);
	if (scale !== scale || scale <= 0) scale = 1;
	return scale;
}

/** Tracks both CurrentCamera replacement and the active camera's viewport changes. */
export function useViewportSize() {
	const size = source(Workspace.CurrentCamera?.ViewportSize ?? new Vector2(DESIGN_WIDTH, DESIGN_HEIGHT));
	let viewportConnection: RBXScriptConnection | undefined;

	const bindCamera = () => {
		viewportConnection?.Disconnect();
		viewportConnection = undefined;
		const camera = Workspace.CurrentCamera;
		if (!camera) {
			size(new Vector2(DESIGN_WIDTH, DESIGN_HEIGHT));
			return;
		}
		size(camera.ViewportSize);
		viewportConnection = camera.GetPropertyChangedSignal("ViewportSize").Connect(() => {
			size(camera.ViewportSize);
		});
	};

	bindCamera();
	const cameraConnection = Workspace.GetPropertyChangedSignal("CurrentCamera").Connect(bindCamera);
	cleanup(() => {
		cameraConnection.Disconnect();
		viewportConnection?.Disconnect();
		viewportConnection = undefined;
	});

	return size;
}

export function createUiScale(options: UiScaleOptions = {}) {
	const viewport = useViewportSize();
	return create("UIScale")({
		Name: "ResponsiveUiScale",
		Scale: () => computeUiScale(viewport(), options),
	});
}
