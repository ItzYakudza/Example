import { create, cleanup, source } from "@rbxts/vide";
import { RunService, Workspace } from "@rbxts/services";

/** Design canvas — everything in Offset is authored for this size */
export const DESIGN_WIDTH = 1920;
export const DESIGN_HEIGHT = 1080;

export type ScaleMode = "contain" | "cover" | "width" | "height";

export interface UiScaleOptions {
	/** How to fit design into viewport. Default: contain (letterbox-safe). */
	mode?: ScaleMode;
	/** Min scale clamp (optional). */
	min?: number;
	/** Max scale clamp (optional). */
	max?: number;
}

/**
 * Compute scale factor from current viewport vs 1920×1080 design.
 */
export function computeUiScale(viewport: Vector2, options: UiScaleOptions = {}): number {
	const mode = options.mode ?? "contain";
	const sx = viewport.X / DESIGN_WIDTH;
	const sy = viewport.Y / DESIGN_HEIGHT;

	let scale: number;
	if (mode === "width") scale = sx;
	else if (mode === "height") scale = sy;
	else if (mode === "cover") scale = math.max(sx, sy);
	else scale = math.min(sx, sy); // contain

	if (options.min !== undefined) scale = math.max(scale, options.min);
	if (options.max !== undefined) scale = math.min(scale, options.max);

	if (scale !== scale || scale <= 0) scale = 1;
	return scale;
}

/**
 * Reactive viewport size source. Call inside a Vide root/mount scope.
 */
export function useViewportSize() {
	const camera = Workspace.CurrentCamera;
	const size = source(camera?.ViewportSize ?? new Vector2(DESIGN_WIDTH, DESIGN_HEIGHT));

	if (camera) {
		const conn = camera.GetPropertyChangedSignal("ViewportSize").Connect(() => {
			size(camera.ViewportSize);
		});
		cleanup(() => conn.Disconnect());
	}

	const camConn = Workspace.GetPropertyChangedSignal("CurrentCamera").Connect(() => {
		const cam = Workspace.CurrentCamera;
		if (cam) size(cam.ViewportSize);
	});
	cleanup(() => camConn.Disconnect());

	return size;
}

/**
 * UIScale bound to viewport / 1920×1080.
 * Parent under ScreenGui so all Offset children scale together.
 */
export function createUiScale(options: UiScaleOptions = {}) {
	const viewport = useViewportSize();

	return create("UIScale")({
		Name: "ResponsiveUiScale",
		Scale: () => computeUiScale(viewport(), options),
	});
}


/**
 * Converts offset-based child layout into proportions of its parent.
 * Window roots, title/close controls and scrolling content keep their authored offsets.
 */
export function applyResponsiveLayout(root: Instance) {
	const isInsideScrollingFrame = (instance: Instance) => {
		let current = instance.Parent;
		while (current && current !== root) {
			if (current.IsA("ScrollingFrame")) return true;
			current = current.Parent;
		}
		return false;
	};

	const process = (instance: Instance) => {
		if (!instance.IsA("GuiObject") || instance.Parent === root) return;
		if (instance.IsA("ScrollingFrame") || instance.Name === "Title" || instance.Name === "Close") return;
		if (isInsideScrollingFrame(instance)) return;

		let applying = false;
		const convert = () => {
			if (applying || !instance.Parent?.IsA("GuiObject") || isInsideScrollingFrame(instance)) return;
			const parentSize = instance.Parent.AbsoluteSize;
			if (parentSize.X <= 0 || parentSize.Y <= 0) return;

			applying = true;
			const size = instance.Size;
			const position = instance.Position;
			instance.Size = new UDim2(
				size.X.Scale + size.X.Offset / parentSize.X, 0,
				size.Y.Scale + size.Y.Offset / parentSize.Y, 0,
			);
			instance.Position = new UDim2(
				position.X.Scale + position.X.Offset / parentSize.X, 0,
				position.Y.Scale + position.Y.Offset / parentSize.Y, 0,
			);
			applying = false;
		};

		const sizeConnection = instance.GetPropertyChangedSignal("Size").Connect(convert);
		const positionConnection = instance.GetPropertyChangedSignal("Position").Connect(convert);
		cleanup(() => {
			sizeConnection.Disconnect();
			positionConnection.Disconnect();
		});

		task.spawn(() => {
			RunService.RenderStepped.Wait();
			convert();
		});
	};

	for (const descendant of root.GetDescendants()) process(descendant);
	const added = root.DescendantAdded.Connect(process);
	cleanup(() => added.Disconnect());
}
