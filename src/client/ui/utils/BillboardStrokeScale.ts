import { RunService, Workspace } from "@rbxts/services";

export interface BillboardStrokeScaleOptions {
	/** Camera distance at which UIStroke uses its authored Thickness. */
	referenceDistance?: number;
	/** Lower bound prevents outlines from disappearing completely. */
	minScale?: number;
	/** Upper bound prevents outlines from becoming too thick nearby. */
	maxScale?: number;
}

interface BillboardStrokeEntry {
	Billboard: BillboardGui;
	Strokes: Map<UIStroke, number>;
	Options: Required<BillboardStrokeScaleOptions>;
	DescendantConnection: RBXScriptConnection;
	DestroyingConnection: RBXScriptConnection;
}

const entries = new Map<BillboardGui, BillboardStrokeEntry>();
let renderConnection: RBXScriptConnection | undefined;

function getWorldPosition(billboard: BillboardGui): Vector3 | undefined {
	const adornee = billboard.Adornee ?? billboard.Parent;
	if (!adornee) return undefined;
	if (adornee.IsA("BasePart")) return adornee.Position;
	if (adornee.IsA("Model")) return adornee.GetPivot().Position;
	return undefined;
}

function collectStroke(entry: BillboardStrokeEntry, instance: Instance) {
	if (!instance.IsA("UIStroke") || entry.Strokes.has(instance)) return;
	entry.Strokes.set(instance, instance.Thickness);
}

function updateEntries() {
	const camera = Workspace.CurrentCamera;
	if (!camera) return;

	for (const [billboard, entry] of entries) {
		if (!billboard.Parent) continue;
		const position = getWorldPosition(billboard);
		if (!position) continue;

		const distance = math.max(camera.CFrame.Position.sub(position).Magnitude, 0.01);
		const scale = math.clamp(
			entry.Options.referenceDistance / distance,
			entry.Options.minScale,
			entry.Options.maxScale,
		);
		for (const [stroke, baseThickness] of entry.Strokes) {
			if (stroke.Parent) stroke.Thickness = baseThickness * scale;
			else entry.Strokes.delete(stroke);
		}
	}
}

function ensureRenderConnection() {
	if (renderConnection) return;
	renderConnection = RunService.PreRender.Connect(updateEntries);
}

/**
 * Keeps BillboardGui UIStroke thickness proportional to the billboard's apparent
 * screen size. The labels and the BillboardGui itself are not scaled.
 */
export function registerBillboardStrokeScaling(
	billboard: BillboardGui,
	options: BillboardStrokeScaleOptions = {},
) {
	const previous = entries.get(billboard);
	if (previous) return;

	const entry: BillboardStrokeEntry = {
		Billboard: billboard,
		Strokes: new Map<UIStroke, number>(),
		Options: {
			referenceDistance: options.referenceDistance ?? 12,
			minScale: options.minScale ?? 0.3,
			maxScale: options.maxScale ?? 1,
		},
		DescendantConnection: undefined as unknown as RBXScriptConnection,
		DestroyingConnection: undefined as unknown as RBXScriptConnection,
	};

	for (const descendant of billboard.GetDescendants()) collectStroke(entry, descendant);
	entry.DescendantConnection = billboard.DescendantAdded.Connect(instance => collectStroke(entry, instance));
	entry.DestroyingConnection = billboard.Destroying.Connect(() => {
		entry.DescendantConnection.Disconnect();
		entry.DestroyingConnection.Disconnect();
		entries.delete(billboard);
		if (entries.size() === 0) {
			renderConnection?.Disconnect();
			renderConnection = undefined;
		}
	});

	entries.set(billboard, entry);
	ensureRenderConnection();
}
