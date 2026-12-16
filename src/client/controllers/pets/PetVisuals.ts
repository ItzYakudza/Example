import { ReplicatedStorage, RunService } from "@rbxts/services";
import { create } from "@rbxts/vide";
import { PET_MODELS_FOLDER, getPet } from "shared/config/Pets";
import type { PetRecord } from "shared/data/PetStacks";
import type { PetVariant } from "shared/config/Pets";
import { Theme } from "client/ui/theme/Theme";
import { weldModelToPrimaryPart } from "shared/utils/ModelUtils";
import { registerBillboardStrokeScaling } from "client/ui/utils/BillboardStrokeScale";

const LOOK_HIGHLIGHT = "PetLookHighlight";
const LOOK_SPARKLES = "PetShinyFX";
const VARIANT_OVERLAY = "PetVariantGlowOverlay";
const PET_OUTLINE = "PetOutline";
const FRONT_CORRECTION_ATTRIBUTE = "PetFrontCorrection";
const WHITE = Color3.fromRGB(255, 255, 255);

/** Roblox renders a limited number of Highlights at once, so every pet effect shares one budget. */
export const FOLLOWER_HIGHLIGHT_LIMIT = 18;
export const REVEAL_HIGHLIGHT_LIMIT = 28;
let activeHighlights = 0;

interface PetBaseAppearance {
	Color: Color3;
	Material: Enum.Material;
	Reflectance: number;
}
interface RainbowPartState { Phase: number; OriginalColor: Color3; }

const baseAppearances = new Map<BasePart, PetBaseAppearance>();
const rainbowParts = new Map<BasePart, RainbowPartState>();
const rainbowGlowParts = new Map<BasePart, number>();
const viewportCleanupConnections = new Map<ViewportFrame, RBXScriptConnection>();
let variantAnimationConnection: RBXScriptConnection | undefined;
let variantAnimationTime = 0;
const GOLD = Color3.fromRGB(255, 200, 45);
const GOLD_BODY = Color3.fromRGB(255, 190, 55);
const GOLD_ACCENT = Color3.fromRGB(255, 222, 125);
const VARIANT_COLORS: Record<PetVariant, Color3> = {
	Normal: Color3.fromRGB(110, 220, 255), Gold: GOLD, Rainbow: Color3.fromRGB(185, 110, 255),
};
export function variantColor(variant: PetVariant | undefined): Color3 { return VARIANT_COLORS[variant ?? "Normal"]; }

export function followerKey(record: PetRecord): string {
	return record.PetId + ":" + (record.Variant ?? "Normal") + ":" + (record.Shiny ? "S" : "N");
}

export function getPivot(instance: Instance): CFrame {
	if (instance.IsA("Model")) return instance.GetPivot();
	if (instance.IsA("BasePart")) return instance.CFrame;
	return CFrame.identity;
}

export function setPivot(instance: Model, pivot: CFrame) {
	// Keep imported templates facing the camera even when their world pivot is repositioned.
	const target = instance.GetAttribute(FRONT_CORRECTION_ATTRIBUTE) === true
		? pivot.mul(CFrame.Angles(0, math.pi, 0))
		: pivot;
	instance.PivotTo(target);
}

/** Uses the same forward-vector convention as followers; imported templates receive their front correction in setPivot. */
export function setPetFacing(instance: Model, position: Vector3, forward: Vector3) {
	const direction = forward.Magnitude > 0.001 ? forward.Unit : new Vector3(0, 0, -1);
	setPivot(instance, CFrame.lookAt(position, position.add(direction)));
}

export function collectParts(instance: Instance): BasePart[] {
	const parts: BasePart[] = [];
	if (instance.IsA("BasePart")) parts.push(instance);
	for (const child of instance.GetDescendants()) if (child.IsA("BasePart")) parts.push(child);
	return parts;
}

export function preparePet(instance: Model): BasePart[] {
	const parts = collectParts(instance);
	const root = instance.PrimaryPart;
	for (const part of parts) {
		part.Anchored = part === root;
		part.CanCollide = false;
		part.CanTouch = false;
		part.CanQuery = false;
		part.Massless = true;
	}
	return parts;
}

export function getPrimary(instance: Model): BasePart | undefined {
	return instance.PrimaryPart ?? undefined;
}

export function getExtents(instance: Model): Vector3 {
	return instance.GetExtentsSize();
}

/** Scales a pet so its largest side equals `studs`. */
export function fitToSize(instance: Model, studs: number) {
	const size = getExtents(instance);
	const largest = math.max(size.X, size.Y, size.Z);
	if (largest <= 0) return;
	instance.ScaleTo(instance.GetScale() * (studs / largest));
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
function buildProceduralPet(petId: string): Model {
	const definition = getPet(petId);
	const hue = (hashString(petId) % 360) / 360;
	const body = Color3.fromHSV(hue, 0.45, 0.98);
	const dark = Color3.fromRGB(30, 30, 45);
	const belly = body.Lerp(Color3.fromRGB(255, 255, 255), 0.55);

	const model = new Instance("Model");
	model.Name = petId;
	const main = addPart(model, "Root", Enum.PartType.Ball, new Vector3(2.2, 2, 2.2), Vector3.zero, body);
	model.PrimaryPart = main;
	addPart(model, "Belly", Enum.PartType.Ball, new Vector3(1.4, 1.2, 1), new Vector3(0, -0.35, -0.7), belly);
	addPart(model, "EyeL", Enum.PartType.Ball, new Vector3(0.38, 0.46, 0.3), new Vector3(-0.45, 0.3, -0.98), dark);
	addPart(model, "EyeR", Enum.PartType.Ball, new Vector3(0.38, 0.46, 0.3), new Vector3(0.45, 0.3, -0.98), dark);
	addPart(model, "EarL", Enum.PartType.Ball, new Vector3(0.7, 0.9, 0.5), new Vector3(-0.7, 1.05, 0), body);
	addPart(model, "EarR", Enum.PartType.Ball, new Vector3(0.7, 0.9, 0.5), new Vector3(0.7, 1.05, 0), body);
	addPart(model, "FootL", Enum.PartType.Ball, new Vector3(0.7, 0.5, 0.9), new Vector3(-0.6, -0.95, -0.3), belly);
	addPart(model, "FootR", Enum.PartType.Ball, new Vector3(0.7, 0.5, 0.9), new Vector3(0.6, -0.95, -0.3), belly);
	addPart(model, "Tail", Enum.PartType.Ball, new Vector3(0.6, 0.6, 0.6), new Vector3(0, -0.2, 1.1), belly);
	if (definition && (definition.Rarity === "Epic" || definition.Rarity === "Legendary")) {
		// A small crown-like tuft distinguishes the top rarities at a glance.
		addPart(model, "Crest", Enum.PartType.Ball, new Vector3(0.5, 0.7, 0.5), new Vector3(0, 1.15, -0.2), Theme.rarity[definition.Rarity].Keypoints[1].Value);
	}
	weldModelToPrimaryPart(model);
	return model;
}

/** A fresh pet model: only Models with a PrimaryPart are valid imported assets. */
export function createPetModel(petId: string, _variant: PetVariant = "Normal"): Model {
	const template = ReplicatedStorage.FindFirstChild(PET_MODELS_FOLDER)?.FindFirstChild(petId);
	if (template && template.IsA("Model") && template.PrimaryPart) {
		const clone = template.Clone();
		// Keep the correction as metadata: later setPivot calls otherwise overwrite the rotation.
		clone.SetAttribute(FRONT_CORRECTION_ATTRIBUTE, true);
		weldModelToPrimaryPart(clone);
		return clone;
	}
	return buildProceduralPet(petId);
}

// ---------------------------------------------------------------------------
// Look (shared outline + material variants + shiny sparkles)
// ---------------------------------------------------------------------------
function stopVariantAnimationWhenIdle() {
	if (rainbowParts.size() > 0 || rainbowGlowParts.size() > 0) return;
	variantAnimationConnection?.Disconnect();
	variantAnimationConnection = undefined;
	variantAnimationTime = 0;
}
function isAccentPart(part: BasePart): boolean {
	const name = string.lower(part.Name);
	return string.find(name, "ear", 1, true)[0] !== undefined || string.find(name, "belly", 1, true)[0] !== undefined ||
		string.find(name, "muzzle", 1, true)[0] !== undefined || string.find(name, "foot", 1, true)[0] !== undefined ||
		string.find(name, "tail", 1, true)[0] !== undefined || string.find(name, "accent", 1, true)[0] !== undefined;
}

function rememberAppearance(part: BasePart): PetBaseAppearance {
	let appearance = baseAppearances.get(part);
	if (!appearance) {
		appearance = { Color: part.Color, Material: part.Material, Reflectance: part.Reflectance };
		baseAppearances.set(part, appearance);
	}
	return appearance;
}
function restoreAppearance(part: BasePart) {
	const appearance = baseAppearances.get(part);
	if (!appearance) return;
	part.Color = appearance.Color;
	part.Material = appearance.Material;
	part.Reflectance = appearance.Reflectance;
	baseAppearances.delete(part);
}

/** Gently tints the original mesh instead of deleting its texture maps or authored details. */
function applyGolden(instance: Model) {
	for (const part of collectParts(instance)) {
		const original = rememberAppearance(part);
		const target = isAccentPart(part) ? GOLD_ACCENT : GOLD_BODY;
		part.Color = original.Color.Lerp(target, 0.62);
		part.Material = Enum.Material.SmoothPlastic;
		part.Reflectance = math.min(original.Reflectance, 0.06);
	}
}
function stopRainbow(instance: Model) {
	for (const part of collectParts(instance)) {
		rainbowParts.delete(part);
		restoreAppearance(part);
	}
	stopVariantAnimationWhenIdle();
}
function startRainbow(instance: Model) {
	const parts = collectParts(instance);
	for (let index = 0; index < parts.size(); index++) {
		const part = parts[index];
		const original = rememberAppearance(part);
		rainbowParts.set(part, { Phase: (index / math.max(parts.size(), 1)) * 0.12, OriginalColor: original.Color });
		part.Material = Enum.Material.SmoothPlastic;
		part.Reflectance = math.min(original.Reflectance, 0.04);
	}
	if (variantAnimationConnection) return;
	variantAnimationConnection = RunService.PreRender.Connect((deltaTime) => {
		variantAnimationTime += deltaTime;
		const stale: BasePart[] = [];
		for (const [glow, phase] of rainbowGlowParts) {
			if (!glow.Parent) { rainbowGlowParts.delete(glow); continue; }
			glow.Color = Color3.fromHSV((variantAnimationTime * 0.09 + phase) % 1, 0.85, 1);
		}
		for (const [part, state] of rainbowParts) {
			if (!part.Parent) { stale.push(part); continue; }
			const hue = (variantAnimationTime * 0.09 + state.Phase) % 1;
			const target = Color3.fromHSV(hue, 1, 1);
			part.Color = state.OriginalColor.Lerp(target, 0.88);
		}
		for (const part of stale) { rainbowParts.delete(part); baseAppearances.delete(part); }
		stopVariantAnimationWhenIdle();
	});
}
function removeVariantGlow(instance: Model) {
	const existing = instance.FindFirstChild(VARIANT_OVERLAY);
	if (existing && existing.IsA("BasePart")) {
		rainbowGlowParts.delete(existing);
		existing.Destroy();
	}
	stopVariantAnimationWhenIdle();
}

/** One translucent neon shell replaces separate Highlight and light-emitter glow objects. */
function addVariantGlow(instance: Model, variant: "Gold" | "Rainbow") {
	const primary = getPrimary(instance);
	if (!primary) return;

	const glow = new Instance("Part");
	glow.Name = VARIANT_OVERLAY;
	glow.Shape = Enum.PartType.Ball;
	glow.Size = getExtents(instance).mul(1.16);
	glow.CFrame = primary.CFrame;
	glow.Color = variant === "Gold" ? Color3.fromRGB(255, 195, 65) : Color3.fromRGB(190, 105, 255);
	glow.Material = Enum.Material.Neon;
	glow.Transparency = 0.72;
	glow.CastShadow = false;
	glow.Anchored = false;
	glow.Massless = true;
	glow.CanCollide = false;
	glow.CanTouch = false;
	glow.CanQuery = false;
	glow.Parent = instance;

	const weld = new Instance("WeldConstraint");
	weld.Part0 = primary;
	weld.Part1 = glow;
	weld.Parent = glow;

	if (variant === "Rainbow") rainbowGlowParts.set(glow, 0.08);
}

/** Applies a variant directly to the base model; original geometry and texture assets remain intact. */
export function applyVariantOverlay(instance: Model, variant: PetVariant | undefined, showGlow = true) {
	const resolved = variant ?? "Normal";
	stopRainbow(instance);
	removeVariantGlow(instance);
	if (resolved === "Gold") {
		applyGolden(instance);
		if (showGlow) addVariantGlow(instance, "Gold");
	} else if (resolved === "Rainbow") {
		startRainbow(instance);
		if (showGlow) addVariantGlow(instance, "Rainbow");
	}
}

/** Adds the common translucent white fill and black contour to every pet in the adorned model. */
export function addPetOutline(instance: Model): Highlight {
	const existing = instance.FindFirstChild(PET_OUTLINE);
	if (existing && existing.IsA("Highlight")) {
		existing.Adornee = instance;
		existing.OutlineColor = Color3.fromRGB(0, 0, 0);
		existing.FillTransparency = 1;
		existing.OutlineTransparency = 0.6;
		return existing;
	}

	const highlight = new Instance("Highlight");
	highlight.Name = PET_OUTLINE;
	highlight.Adornee = instance;
	highlight.DepthMode = Enum.HighlightDepthMode.Occluded;
	highlight.OutlineColor = Color3.fromRGB(0, 0, 0);
	highlight.FillTransparency = 1;
	highlight.OutlineTransparency = 0.6;
	highlight.Parent = instance;
	return highlight;
}

/** Adds the in-world name and rarity label above a follower model. */
export function addPetInfo(instance: Model, petId: string): BillboardGui | undefined {
	const primary = getPrimary(instance);
	if (!primary) return undefined;
	const existing = primary.FindFirstChild("PetInfo");
	if (existing && existing.IsA("BillboardGui")) {
		registerBillboardStrokeScaling(existing);
		return existing;
	}

	const definition = getPet(petId);
	if (!definition) return undefined;

	const extents = getExtents(instance);
	const billboard = new Instance("BillboardGui");
	billboard.Name = "PetInfo";
	billboard.Adornee = primary;
	billboard.Size = UDim2.fromScale(4, 1.05);
	billboard.StudsOffsetWorldSpace = new Vector3(0, extents.Y * 0.65 + 0.65, 0);
	billboard.MaxDistance = 110;
	billboard.AlwaysOnTop = false;
	billboard.LightInfluence = 0;
	billboard.ResetOnSpawn = false;
	billboard.Parent = primary;

	const name = new Instance("TextLabel");
	name.Name = "PetName";
	name.BackgroundTransparency = 1;
	name.Size = UDim2.fromScale(1, 0.58);
	name.Position = UDim2.fromScale(0, 0);
	name.FontFace = Theme.fonts.display;
	name.Text = definition.Name;
	name.TextColor3 = WHITE;
	name.TextScaled = true;
	name.TextWrapped = true;
	name.TextStrokeTransparency = 1;
	const nameStroke = new Instance("UIStroke");
	nameStroke.Color = Theme.colors.textOutline;
	nameStroke.Thickness = 2.5;
	nameStroke.Parent = name;
	name.Parent = billboard;

	const rarity = new Instance("TextLabel");
	rarity.Name = "PetRarity";
	rarity.BackgroundTransparency = 1;
	rarity.Size = UDim2.fromScale(1, 0.42);
	rarity.Position = UDim2.fromScale(0, 0.58);
	rarity.FontFace = Theme.fonts.display;
	rarity.Text = definition.Rarity;
	rarity.TextColor3 = WHITE;
	const rarityGradient = new Instance("UIGradient");
	rarityGradient.Color = Theme.rarity[definition.Rarity];
	rarityGradient.Rotation = 90;
	rarityGradient.Parent = rarity;
	rarity.TextScaled = true;
	rarity.TextWrapped = true;
	rarity.TextStrokeTransparency = 1;
	const rarityStroke = new Instance("UIStroke");
	rarityStroke.Color = Theme.colors.textOutline;
	rarityStroke.Thickness = 2.5;
	rarityStroke.Parent = rarity;
	rarity.Parent = billboard;
	registerBillboardStrokeScaling(billboard);
	return billboard;
}

export function clearLook(instance: Instance) {
	instance.FindFirstChild(LOOK_HIGHLIGHT)?.Destroy();
	if (instance.IsA("Model")) {
		stopRainbow(instance);
		for (const part of collectParts(instance)) restoreAppearance(part);
	}
	if (instance.IsA("Model")) removeVariantGlow(instance);
	for (const child of instance.GetDescendants()) if (child.Name === LOOK_SPARKLES) child.Destroy();
}
export function addHighlight(instance: Instance, alwaysOnTop: boolean, limit: number) {
	if (activeHighlights >= limit) return;
	const highlight = new Instance("Highlight");
	highlight.Name = LOOK_HIGHLIGHT;
	highlight.DepthMode = alwaysOnTop ? Enum.HighlightDepthMode.AlwaysOnTop : Enum.HighlightDepthMode.Occluded;
	highlight.OutlineTransparency = 0.6;
	highlight.OutlineColor = Color3.fromRGB(0, 0, 0);
	activeHighlights++;
	highlight.Destroying.Once(() => {
		activeHighlights--;
	});
	highlight.Parent = instance;
}

export function applyLook(instance: Model, record: { Variant?: PetVariant; Shiny?: boolean }) {
	clearLook(instance);
	applyVariantOverlay(instance, record.Variant);
	if (record.Shiny) {
		const primary = getPrimary(instance);
		if (!primary) return;
		const sparkles = new Instance("ParticleEmitter");
		sparkles.Name = LOOK_SPARKLES;
		sparkles.Texture = "rbxasset://textures/particles/sparkles_main.dds";
		sparkles.Rate = 3;
		sparkles.Lifetime = new NumberRange(0.8, 1.3);
		sparkles.Speed = new NumberRange(0.5, 1.2);
		sparkles.SpreadAngle = new Vector2(180, 180);
		sparkles.Size = new NumberSequence([new NumberSequenceKeypoint(0, 0.35), new NumberSequenceKeypoint(1, 0)]);
		sparkles.LightEmission = 1;
		sparkles.Rotation = new NumberRange(0, 360);
		sparkles.RotSpeed = new NumberRange(-90, 90);
		sparkles.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 1),
			new NumberSequenceKeypoint(0.18, 0.05),
			new NumberSequenceKeypoint(0.72, 0.05),
			new NumberSequenceKeypoint(1, 1),
		]);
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
	backgroundTransparency?: number;
	cornerRadius?: number;
}

/** Shows `petId` in a viewport, replacing whatever was there. Pass undefined to clear it. */
export function fillViewport(viewport: ViewportFrame, petId: string | undefined, variant: PetVariant = "Normal", shiny = false) {
	if (!viewportCleanupConnections.has(viewport)) {
		let connection: RBXScriptConnection;
		connection = viewport.Destroying.Connect(() => {
			connection.Disconnect();
			viewportCleanupConnections.delete(viewport);
			const existingWorld = viewport.FindFirstChildWhichIsA("WorldModel");
			if (existingWorld) {
				for (const child of existingWorld.GetChildren()) {
					if (child.IsA("Model")) clearLook(child);
					child.Destroy();
				}
			}
		});
		viewportCleanupConnections.set(viewport, connection);
	}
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
	for (const child of world.GetChildren()) {
		if (child.IsA("Model")) clearLook(child);
		child.Destroy();
	}
	if (petId === undefined) return;

	const model = createPetModel(petId, variant);
	preparePet(model);
	// Normalize all pet models by their bounding-box longest axis before framing the camera.
	fitToSize(model, 3.2);
	applyLook(model, { Variant: variant, Shiny: shiny });
	addPetOutline(model);
	model.Parent = world;
	const size = getExtents(model);
	const focus = new Vector3(0, size.Y * 0.1, 0);
	const distance = 5.5;
	camera.CFrame = CFrame.lookAt(focus.add(new Vector3(distance * 0.35, size.Y * 0.18, distance)), focus);
	// Match the follower convention: the uncorrected pivot faces away from the viewer.
	setPetFacing(model, Vector3.zero, camera.CFrame.LookVector);
}

export function PetViewport(props: PetViewportProps, petId?: string, variant: PetVariant = "Normal", shiny = false): ViewportFrame {
	const viewport = create("ViewportFrame")({
		Name: props.name ?? "PetViewport",
		Size: props.size,
		Position: props.position,
		AnchorPoint: props.anchorPoint,
		BackgroundColor3: props.backgroundColor ?? Color3.fromRGB(26, 30, 68),
		BackgroundTransparency: props.backgroundTransparency ?? 0,
		BorderSizePixel: 0,
		Ambient: Color3.fromRGB(210, 220, 255),
		LightColor: Color3.fromRGB(255, 255, 255),
		LightDirection: new Vector3(-1, -1, -1),
		[0]: create("UICorner")({ CornerRadius: new UDim(0, props.cornerRadius ?? 10) }),
	}) as ViewportFrame;
	fillViewport(viewport, petId, variant, shiny);
	return viewport;
}

