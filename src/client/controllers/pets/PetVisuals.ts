import { ReplicatedStorage } from "@rbxts/services";
import { create } from "@rbxts/vide";
import { PET_MODELS_FOLDER, getPet } from "shared/config/Pets";
import { PetRecord, PetVariant } from "shared/data/PlayerData";
import { Theme } from "client/ui/theme/Theme";

const LOOK_HIGHLIGHT = "PetLookHighlight";
const LOOK_SPARKLES = "PetShinyFX";
const FRONT_CORRECTION_ATTRIBUTE = "PetFrontCorrection";

/** Roblox renders a limited number of Highlights at once, so every pet effect shares one budget. */
export const FOLLOWER_HIGHLIGHT_LIMIT = 18;
export const REVEAL_HIGHLIGHT_LIMIT = 28;
let activeHighlights = 0;

const VARIANT_COLORS: Record<PetVariant, Color3> = {
	Normal: Color3.fromRGB(110, 220, 255),
	Gold: Color3.fromRGB(255, 195, 65),
	Rainbow: Color3.fromRGB(185, 110, 255),
};

export function variantColor(variant: PetVariant | undefined): Color3 {
	return VARIANT_COLORS[variant ?? "Normal"];
}

export function followerKey(record: PetRecord): string {
	return record.PetId + ":" + (record.Variant ?? "Normal") + ":" + (record.Shiny ? "S" : "N");
}

export function getPivot(instance: Instance): CFrame {
	if (instance.IsA("Model")) return instance.GetPivot();
	if (instance.IsA("BasePart")) return instance.CFrame;
	return CFrame.identity;
}

export function setPivot(instance: Instance, pivot: CFrame) {
	// Keep imported templates facing the camera even when their world pivot is repositioned.
	const target = instance.GetAttribute(FRONT_CORRECTION_ATTRIBUTE) === true
		? pivot.mul(CFrame.Angles(0, math.pi, 0))
		: pivot;
	if (instance.IsA("Model")) instance.PivotTo(target);
	else if (instance.IsA("BasePart")) instance.CFrame = target;
}

/** Uses the same forward-vector convention as followers; imported templates receive their front correction in setPivot. */
export function setPetFacing(instance: Instance, position: Vector3, forward: Vector3) {
	const direction = forward.Magnitude > 0.001 ? forward.Unit : new Vector3(0, 0, -1);
	setPivot(instance, CFrame.lookAt(position, position.add(direction)));
}

export function collectParts(instance: Instance): BasePart[] {
	const parts: BasePart[] = [];
	if (instance.IsA("BasePart")) parts.push(instance);
	for (const child of instance.GetDescendants()) if (child.IsA("BasePart")) parts.push(child);
	return parts;
}

export function preparePet(instance: Instance): BasePart[] {
	const parts = collectParts(instance);
	for (const part of parts) {
		part.Anchored = true;
		part.CanCollide = false;
		part.CanTouch = false;
		part.CanQuery = false;
		part.Massless = true;
	}
	return parts;
}

export function getPrimary(instance: Instance): BasePart | undefined {
	if (instance.IsA("BasePart")) return instance;
	if (instance.IsA("Model")) return instance.PrimaryPart ?? collectParts(instance)[0];
	return undefined;
}

export function getExtents(instance: Instance): Vector3 {
	if (instance.IsA("Model")) return instance.GetExtentsSize();
	if (instance.IsA("BasePart")) return instance.Size;
	return new Vector3(2, 2, 2);
}

/** Scales a pet so its largest side equals `studs`. */
export function fitToSize(instance: Instance, studs: number) {
	const size = getExtents(instance);
	const largest = math.max(size.X, size.Y, size.Z);
	if (largest <= 0) return;
	const factor = studs / largest;
	if (instance.IsA("Model")) instance.ScaleTo(instance.GetScale() * factor);
	else if (instance.IsA("BasePart")) instance.Size = instance.Size.mul(factor);
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------
function hashString(text: string): number {
	let hash = 7;
	for (const [, code] of utf8.codes(text)) hash = (hash * 31 + code) % 1000003;
	return hash;
}

function addPart(model: Model, name: string, shape: Enum.PartType, size: Vector3, offset: Vector3, color: Color3): Part {
	const part = new Instance("Part");
	part.Name = name;
	part.Shape = shape;
	part.Size = size;
	part.Color = color;
	part.Material = Enum.Material.SmoothPlastic;
	part.TopSurface = Enum.SurfaceType.Smooth;
	part.BottomSurface = Enum.SurfaceType.Smooth;
	part.CFrame = new CFrame(offset);
	part.Parent = model;
	return part;
}

/** Cute blob used whenever no hand-made model exists in ReplicatedStorage.PetModels, so a pet is never invisible. */
function buildProceduralPet(petId: string, variant: PetVariant): Model {
	const definition = getPet(petId);
	const hue = (hashString(petId) % 360) / 360;
	let body = Color3.fromHSV(hue, 0.45, 0.98);
	if (variant === "Gold") body = Color3.fromRGB(255, 200, 70);
	else if (variant === "Rainbow") body = Color3.fromRGB(205, 140, 255);
	const dark = Color3.fromRGB(30, 30, 45);
	const belly = body.Lerp(Color3.fromRGB(255, 255, 255), 0.55);

	const model = new Instance("Model");
	model.Name = petId;
	const main = addPart(model, "Body", Enum.PartType.Ball, new Vector3(2.2, 2, 2.2), Vector3.zero, body);
	model.PrimaryPart = main;
	addPart(model, "Belly", Enum.PartType.Ball, new Vector3(1.4, 1.2, 1), new Vector3(0, -0.35, -0.7), belly);
	addPart(model, "EyeL", Enum.PartType.Ball, new Vector3(0.38, 0.46, 0.3), new Vector3(-0.45, 0.3, -0.98), dark);
	addPart(model, "EyeR", Enum.PartType.Ball, new Vector3(0.38, 0.46, 0.3), new Vector3(0.45, 0.3, -0.98), dark);
	addPart(model, "EarL", Enum.PartType.Ball, new Vector3(0.7, 0.9, 0.5), new Vector3(-0.7, 1.05, 0), body);
	addPart(model, "EarR", Enum.PartType.Ball, new Vector3(0.7, 0.9, 0.5), new Vector3(0.7, 1.05, 0), body);
	addPart(model, "FootL", Enum.PartType.Ball, new Vector3(0.7, 0.5, 0.9), new Vector3(-0.6, -0.95, -0.3), belly);
	addPart(model, "FootR", Enum.PartType.Ball, new Vector3(0.7, 0.5, 0.9), new Vector3(0.6, -0.95, -0.3), belly);
	addPart(model, "Tail", Enum.PartType.Ball, new Vector3(0.6, 0.6, 0.6), new Vector3(0, -0.2, 1.1), belly);
	if (variant === "Rainbow" || variant === "Gold") {
		for (const part of collectParts(model)) part.Material = Enum.Material.Metal;
	}
	if (definition && (definition.Rarity === "Epic" || definition.Rarity === "Legendary")) {
		// A small crown-like tuft distinguishes the top rarities at a glance.
		addPart(model, "Crest", Enum.PartType.Ball, new Vector3(0.5, 0.7, 0.5), new Vector3(0, 1.15, -0.2), Theme.rarity[definition.Rarity]);
	}
	return model;
}

/** A fresh pet model: the designer's template when it exists, otherwise a generated one. */
export function createPetModel(petId: string, variant: PetVariant = "Normal"): Instance {
	const template = ReplicatedStorage.FindFirstChild(PET_MODELS_FOLDER)?.FindFirstChild(petId);
	if (template && (template.IsA("Model") || template.IsA("BasePart"))) {
		const clone = template.Clone();
		// Keep the correction as metadata: later setPivot calls otherwise overwrite the rotation.
		clone.SetAttribute(FRONT_CORRECTION_ATTRIBUTE, true);
		return clone;
	}
	return buildProceduralPet(petId, variant);
}

// ---------------------------------------------------------------------------
// Look (variant highlight + shiny sparkles)
// ---------------------------------------------------------------------------
export function clearLook(instance: Instance) {
	instance.FindFirstChild(LOOK_HIGHLIGHT)?.Destroy();
	for (const child of instance.GetDescendants()) if (child.Name === LOOK_SPARKLES) child.Destroy();
}

export function addHighlight(instance: Instance, color: Color3, fill: number, alwaysOnTop: boolean, limit: number) {
	if (activeHighlights >= limit) return;
	const highlight = new Instance("Highlight");
	highlight.Name = LOOK_HIGHLIGHT;
	highlight.DepthMode = alwaysOnTop ? Enum.HighlightDepthMode.AlwaysOnTop : Enum.HighlightDepthMode.Occluded;
	highlight.FillTransparency = fill;
	highlight.OutlineTransparency = 0.08;
	highlight.FillColor = color;
	highlight.OutlineColor = color;
	activeHighlights++;
	highlight.Destroying.Once(() => {
		activeHighlights--;
	});
	highlight.Parent = instance;
}

export function applyLook(instance: Instance, record: { Variant?: PetVariant; Shiny?: boolean }, limit: number) {
	clearLook(instance);
	const variant = record.Variant ?? "Normal";
	if (variant === "Normal" && !record.Shiny) return;
	addHighlight(instance, variantColor(variant), variant === "Normal" ? 0.82 : 0.68, false, limit);
	if (record.Shiny) {
		const primary = getPrimary(instance);
		if (!primary) return;
		const sparkles = new Instance("ParticleEmitter");
		sparkles.Name = LOOK_SPARKLES;
		sparkles.Rate = 4;
		sparkles.Lifetime = new NumberRange(0.8, 1.3);
		sparkles.Speed = new NumberRange(0.5, 1.2);
		sparkles.SpreadAngle = new Vector2(180, 180);
		sparkles.Size = new NumberSequence([new NumberSequenceKeypoint(0, 0.35), new NumberSequenceKeypoint(1, 0)]);
		sparkles.LightEmission = 1;
		sparkles.Color = new ColorSequence(Color3.fromRGB(255, 250, 190));
		sparkles.Parent = primary;
	}
}

// ---------------------------------------------------------------------------
// Viewport
// ---------------------------------------------------------------------------
export interface PetViewportProps {
	name?: string;
	size: UDim2;
	position?: UDim2;
	anchorPoint?: Vector2;
	backgroundColor?: Color3;
	cornerRadius?: number;
}

/** Shows `petId` in a viewport, replacing whatever was there. Pass undefined to clear it. */
export function fillViewport(viewport: ViewportFrame, petId: string | undefined, variant: PetVariant = "Normal") {
	let world = viewport.FindFirstChildWhichIsA("WorldModel");
	if (!world) {
		world = new Instance("WorldModel");
		world.Parent = viewport;
	}
	let camera = viewport.CurrentCamera;
	if (!camera) {
		camera = new Instance("Camera");
		camera.Parent = viewport;
		viewport.CurrentCamera = camera;
	}
	world.ClearAllChildren();
	if (petId === undefined) return;

	const model = createPetModel(petId, variant);
	preparePet(model);
	model.Parent = world;
	const size = getExtents(model);
	const focus = new Vector3(0, size.Y * 0.1, 0);
	const distance = math.max(3, size.Magnitude * 1.4);
	camera.CFrame = CFrame.lookAt(focus.add(new Vector3(distance * 0.35, size.Y * 0.18, distance)), focus);
	// Match the follower convention: the uncorrected pivot faces away from the viewer.
	setPetFacing(model, Vector3.zero, camera.CFrame.LookVector);
}

export function PetViewport(props: PetViewportProps, petId?: string, variant: PetVariant = "Normal"): ViewportFrame {
	const viewport = create("ViewportFrame")({
		Name: props.name ?? "PetViewport",
		Size: props.size,
		Position: props.position,
		AnchorPoint: props.anchorPoint,
		BackgroundColor3: props.backgroundColor ?? Theme.colors.windowBottom,
		BorderSizePixel: 0,
		Ambient: Color3.fromRGB(210, 220, 255),
		LightColor: Color3.fromRGB(255, 255, 255),
		LightDirection: new Vector3(-1, -1, -1),
		[0]: create("UICorner")({ CornerRadius: new UDim(0, props.cornerRadius ?? 10) }),
	}) as ViewportFrame;
	fillViewport(viewport, petId, variant);
	return viewport;
}

