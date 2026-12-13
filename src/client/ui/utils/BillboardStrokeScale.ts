import { CollectionService, RunService, Workspace } from "@rbxts/services";

const SCALED_STROKE_TAG = "ScaledStroke";
const BASE_THICKNESS_ATTRIBUTE = "BaseThickness";
const DEFAULT_BASE_DISTANCE = 15;
const DEFAULT_REFERENCE_FOV = 70;
const MIN_THICKNESS = 0.35;
const CHANGE_THRESHOLD = 0.05;

export interface BillboardStrokeScaleOptions {
	/** Distance where the authored thickness is displayed at 1:1. */
	baseDistance?: number;
	/** Backwards-compatible alias for baseDistance. */
	referenceDistance?: number;
	referenceFov?: number;
	minThickness?: number;
	maxScale?: number;
}

interface StrokeEntry {
	BaseThickness: number;
}

interface BillboardEntry {
	Billboard: BillboardGui;
	Strokes: Map<UIStroke, StrokeEntry>;
	Options: Required<BillboardStrokeScaleOptions>;
	AddedConnection: RBXScriptConnection;
	RemovingConnection: RBXScriptConnection;
	DestroyingConnection: RBXScriptConnection;
}

const billboards = new Map<BillboardGui, BillboardEntry>();
const taggedStrokes = new Map<UIStroke, StrokeEntry>();
let heartbeatConnection: RBXScriptConnection | undefined;
let tagAddedConnection: RBXScriptConnection | undefined;
let tagRemovedConnection: RBXScriptConnection | undefined;

function getBaseThickness(stroke: UIStroke): number {
	const value = stroke.GetAttribute(BASE_THICKNESS_ATTRIBUTE);
	if (typeIs(value, "number")) return value;
	const thickness = stroke.Thickness;
	stroke.SetAttribute(BASE_THICKNESS_ATTRIBUTE, thickness);
	return thickness;
}

function getWorldPosition(instance: Instance): Vector3 | undefined {
	if (instance.IsA("Attachment")) return instance.WorldPosition;
	if (instance.IsA("BasePart")) return instance.Position;
	if (instance.IsA("Model")) return instance.GetPivot().Position;
	return undefined;
}

function getBillboardPosition(billboard: BillboardGui): Vector3 | undefined {
	const adornee = billboard.Adornee ?? billboard.Parent;
	return adornee ? getWorldPosition(adornee) : undefined;
}

function getTaggedStrokePosition(stroke: UIStroke): Vector3 | undefined {
	let current = stroke.Parent;
	while (current) {
		if (current.IsA("BillboardGui")) return getBillboardPosition(current);
		if (current.IsA("Attachment") || current.IsA("BasePart") || current.IsA("Model")) {
			return getWorldPosition(current);
		}
		current = current.Parent;
	}
	return undefined;
}

function getNextThickness(
	entry: StrokeEntry,
	distance: number,
	fieldOfView: number,
	options: Required<BillboardStrokeScaleOptions>,
): number {
	const fovFactor = math.tan(math.rad(options.referenceFov) / 2) / math.tan(math.rad(fieldOfView) / 2);
	const scale = (options.baseDistance / math.max(distance, 1)) * fovFactor;
	return math.clamp(
		entry.BaseThickness * scale,
		options.minThickness,
		entry.BaseThickness * options.maxScale,
	);
}

function updateStroke(
	stroke: UIStroke,
	entry: StrokeEntry,
	distance: number,
	fieldOfView: number,
	options: Required<BillboardStrokeScaleOptions>,
) {
	if (!stroke.Parent) return;
	const nextThickness = getNextThickness(entry, distance, fieldOfView, options);
	if (math.abs(stroke.Thickness - nextThickness) > CHANGE_THRESHOLD) {
		stroke.Thickness = nextThickness;
	}
}

function defaultOptions(): Required<BillboardStrokeScaleOptions> {
	return {
		baseDistance: DEFAULT_BASE_DISTANCE,
		referenceDistance: DEFAULT_BASE_DISTANCE,
		referenceFov: DEFAULT_REFERENCE_FOV,
		minThickness: MIN_THICKNESS,
		maxScale: 1.5,
	};
}

function stopHeartbeatWhenIdle() {
	if (billboards.size() > 0 || taggedStrokes.size() > 0) return;
	heartbeatConnection?.Disconnect();
	heartbeatConnection = undefined;
}

function cleanupBillboard(billboard: BillboardGui) {
	const entry = billboards.get(billboard);
	if (!entry) return;
	entry.AddedConnection.Disconnect();
	entry.RemovingConnection.Disconnect();
	entry.DestroyingConnection.Disconnect();
	for (const [stroke, state] of entry.Strokes) {
		if (stroke.Parent) stroke.Thickness = state.BaseThickness;
	}
	entry.Strokes.clear();
	billboards.delete(billboard);
	stopHeartbeatWhenIdle();
}

function collectStroke(entry: BillboardEntry, instance: Instance) {
	if (!instance.IsA("UIStroke") || entry.Strokes.has(instance)) return;
	entry.Strokes.set(instance, { BaseThickness: getBaseThickness(instance) });
}

function isInsideRegisteredBillboard(stroke: UIStroke): boolean {
	let current = stroke.Parent;
	while (current) {
		if (current.IsA("BillboardGui")) return billboards.has(current);
		current = current.Parent;
	}
	return false;
}

function updateAll() {
	const camera = Workspace.CurrentCamera;
	if (!camera) return;
	const cameraPosition = camera.CFrame.Position;
	const fieldOfView = camera.FieldOfView;

	for (const [billboard, entry] of billboards) {
		if (!billboard.Parent) {
			cleanupBillboard(billboard);
			continue;
		}
		if (!billboard.Enabled || !billboard.Adornee) continue;
		const position = getBillboardPosition(billboard);
		if (!position) continue;

		const distance = cameraPosition.sub(position).Magnitude;
		if (billboard.MaxDistance > 0 && distance > billboard.MaxDistance) continue;

		for (const [stroke, state] of entry.Strokes) {
			if (!stroke.Parent) {
				entry.Strokes.delete(stroke);
				continue;
			}
			updateStroke(stroke, state, distance, fieldOfView, entry.Options);
		}
	}

	const options = defaultOptions();
	for (const [stroke, state] of taggedStrokes) {
		if (isInsideRegisteredBillboard(stroke)) continue;
		if (!stroke.Parent || !CollectionService.HasTag(stroke, SCALED_STROKE_TAG)) {
			taggedStrokes.delete(stroke);
			continue;
		}
		const position = getTaggedStrokePosition(stroke);
		if (!position) continue;
		updateStroke(stroke, state, cameraPosition.sub(position).Magnitude, fieldOfView, options);
	}
}

function ensureHeartbeat() {
	if (heartbeatConnection) return;
	heartbeatConnection = RunService.Heartbeat.Connect(updateAll);
}

function registerTaggedStroke(instance: Instance) {
	if (!instance.IsA("UIStroke") || taggedStrokes.has(instance)) return;
	taggedStrokes.set(instance, { BaseThickness: getBaseThickness(instance) });
	ensureHeartbeat();
}

function unregisterTaggedStroke(instance: Instance) {
	if (!instance.IsA("UIStroke")) return;
	const entry = taggedStrokes.get(instance);
	if (!entry) return;
	if (instance.Parent) instance.Thickness = entry.BaseThickness;
	taggedStrokes.delete(instance);
	stopHeartbeatWhenIdle();
}

function ensureTagListeners() {
	if (tagAddedConnection) return;
	for (const instance of CollectionService.GetTagged(SCALED_STROKE_TAG)) registerTaggedStroke(instance);
	tagAddedConnection = CollectionService.GetInstanceAddedSignal(SCALED_STROKE_TAG).Connect(registerTaggedStroke);
	tagRemovedConnection = CollectionService.GetInstanceRemovedSignal(SCALED_STROKE_TAG).Connect(unregisterTaggedStroke);
}

/** Registers a BillboardGui and automatically tracks all current and future descendant UIStrokes. */
export function registerBillboardStrokeScaling(
	billboard: BillboardGui,
	options: BillboardStrokeScaleOptions = {},
) {
	if (billboards.has(billboard)) return;
	const baseDistance = options.baseDistance ?? options.referenceDistance ?? DEFAULT_BASE_DISTANCE;
	const entry: BillboardEntry = {
		Billboard: billboard,
		Strokes: new Map<UIStroke, StrokeEntry>(),
		Options: {
			baseDistance,
			referenceDistance: baseDistance,
			referenceFov: options.referenceFov ?? DEFAULT_REFERENCE_FOV,
			minThickness: options.minThickness ?? MIN_THICKNESS,
			maxScale: options.maxScale ?? 1.5,
		},
		AddedConnection: undefined as unknown as RBXScriptConnection,
		RemovingConnection: undefined as unknown as RBXScriptConnection,
		DestroyingConnection: undefined as unknown as RBXScriptConnection,
	};

	for (const descendant of billboard.GetDescendants()) collectStroke(entry, descendant);
	entry.AddedConnection = billboard.DescendantAdded.Connect(instance => collectStroke(entry, instance));
	entry.RemovingConnection = billboard.DescendantRemoving.Connect(instance => {
		if (!instance.IsA("UIStroke")) return;
		const state = entry.Strokes.get(instance);
		if (state && instance.Parent) instance.Thickness = state.BaseThickness;
		entry.Strokes.delete(instance);
	});
	entry.DestroyingConnection = billboard.Destroying.Connect(() => cleanupBillboard(billboard));
	billboards.set(billboard, entry);
	ensureHeartbeat();
}

/** Add the ScaledStroke CollectionService tag to an individual UIStroke. */
export function registerScaledStroke(stroke: UIStroke) {
	ensureTagListeners();
	CollectionService.AddTag(stroke, SCALED_STROKE_TAG);
	registerTaggedStroke(stroke);
}

/** Remove the ScaledStroke tag and restore the authored thickness. */
export function unregisterScaledStroke(stroke: UIStroke) {
	if (CollectionService.HasTag(stroke, SCALED_STROKE_TAG)) {
		CollectionService.RemoveTag(stroke, SCALED_STROKE_TAG);
	}
	unregisterTaggedStroke(stroke);
}

export function cleanupBillboardStrokeScaling() {
	for (const [billboard] of billboards) cleanupBillboard(billboard);
	for (const [stroke] of taggedStrokes) unregisterTaggedStroke(stroke);
	tagAddedConnection?.Disconnect();
	tagRemovedConnection?.Disconnect();
	tagAddedConnection = undefined;
	tagRemovedConnection = undefined;
	stopHeartbeatWhenIdle();
}

// Pick up CollectionService tags already present and any added later.
ensureTagListeners();
