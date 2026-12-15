import { Players, RunService, SoundService, Workspace } from "@rbxts/services";
import { mount } from "@rbxts/vide";
import { EGG_WORLD_LAYOUT, EggDefinition, PetDefinition, PetRarity, getPet, rarityRank } from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import {
	HATCH_EMPHASIS, HATCH_LAYOUT, HATCH_SOUNDS, HATCH_SOUND_VOLUME, HATCH_TEXT, HATCH_TIMING,
	HATCH_VFX, HatchEmphasis, HatchSoundName, hatchEffectRarity,
} from "shared/config/Hatching";
import { addEggDecor } from "shared/utils/EggBuilder";
import { AutoOpenSwitch } from "client/ui/components/AutoOpenSwitch";
import { Theme } from "client/ui/theme/Theme";
import { Rainbow } from "client/ui/utils/Rainbow";
import {
	REVEAL_HIGHLIGHT_LIMIT, addHighlight, applyLook, createPetModel, fitToSize, preparePet, setPetFacing,
} from "./PetVisuals";

export interface RevealOptions {
	/** Shorter animation, used while auto-hatching. */
	Fast: boolean;
	AutoOpen: () => boolean;
	ToggleAuto: () => void;
	/** True the first time the player sees this pet type (called once per record, in order). */
	IsNew: (record: PetRecord) => boolean;
}

interface Egg {
	Model: Model;
	Cell: Vector3;
}
interface HatchedPet {
	Model: Model;
	BaseScale: number;
	CenterOffset: Vector3;
	Effect: HatchEmphasis;
	Cell: Vector3;
	CellSize: number;
	Phase: number;
	Anchor?: Frame;
	AnchorScale?: UIScale;
	LabelShown: boolean;
}
interface RevealUi {
	Flash: Frame;
	Details: Frame;
	Destroy: () => void;
}

const WHITE = Color3.fromRGB(255, 255, 255);
const COLOR_NEW = Color3.fromRGB(255, 225, 90);
const LABEL_SIZE = new Vector2(244, 94);
const MAX_MODEL_SIZE = 2.6;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function clamp01(value: number): number {
	return math.clamp(value, 0, 1);
}

/** Overshooting ease: `overshoot` is how far past 1 the value travels (0.12 = 12%). */
function easeOutBack(t: number, overshoot: number): number {
	const c1 = overshoot * 17;
	const c3 = c1 + 1;
	const p = t - 1;
	return 1 + c3 * p * p * p + c1 * p * p;
}
function easeOutCubic(t: number): number {
	return 1 - math.pow(1 - t, 3);
}
function easeInCubic(t: number): number {
	return t * t * t;
}
function easeInOutCubic(t: number): number {
	return t < 0.5 ? 4 * t * t * t : 1 - math.pow(-2 * t + 2, 3) / 2;
}
function easeOutQuint(t: number): number {
	return 1 - math.pow(1 - t, 5);
}
function playSound(name: HatchSoundName) {
	const id = HATCH_SOUNDS[name];
	if (id === "") return;
	const sound = new Instance("Sound");
	sound.SoundId = id;
	sound.Volume = HATCH_SOUND_VOLUME;
	sound.Parent = SoundService;
	sound.Ended.Once(() => sound.Destroy());
	sound.Play();
	task.delay(15, () => sound.Destroy());
}

/** Runs `update` every frame for `duration` seconds. Returns false if the camera disappeared. */
function runPhase(
	duration: number,
	onFrame: (camera: Camera, deltaTime: number) => void,
	update: (t: number, elapsed: number, camera: Camera) => void,
): boolean {
	const start = os.clock();
	let previous = start;
	while (true) {
		const camera = Workspace.CurrentCamera;
		if (!camera) return false;
		const now = os.clock();
		const elapsed = now - start;
		const t = duration > 0 ? clamp01(elapsed / duration) : 1;
		onFrame(camera, now - previous);
		previous = now;
		update(t, elapsed, camera);
		if (t >= 1) return true;
		RunService.PreRender.Wait();
	}
}

// ---------------------------------------------------------------------------
// Screen overlay
// ---------------------------------------------------------------------------
function fullFrame(name: string, color: Color3, zIndex: number): Frame {
	const frame = new Instance("Frame");
	frame.Name = name;
	frame.Size = UDim2.fromScale(1, 1);
	frame.BackgroundColor3 = color;
	frame.BackgroundTransparency = 1;
	frame.BorderSizePixel = 0;
	frame.ZIndex = zIndex;
	return frame;
}

function addText(parent: Instance, name: string, text: string, color: Color3, y: number, height: number, size: number, font: Font): TextLabel {
	const label = new Instance("TextLabel");
	label.Name = name;
	label.Size = new UDim2(1, 0, 0, height);
	label.Position = UDim2.fromOffset(0, y);
	label.BackgroundTransparency = 1;
	label.Text = text;
	label.TextSize = size;
	label.TextScaled = true;
	label.TextWrapped = true;
	label.TextXAlignment = Enum.TextXAlignment.Center;
	label.TextYAlignment = Enum.TextYAlignment.Center;
	const textConstraint = new Instance("UITextSizeConstraint");
	textConstraint.MinTextSize = 8;
	textConstraint.MaxTextSize = size;
	textConstraint.Parent = label;
	label.FontFace = font;
	label.TextColor3 = color;
	label.ZIndex = 6;
	const stroke = new Instance("UIStroke");
	stroke.Color = Theme.colors.textOutline;
	stroke.Thickness = Theme.sizes.textStroke;
	stroke.LineJoinMode = Enum.LineJoinMode.Bevel;
	stroke.Parent = label;
	label.Parent = parent;
	return label;
}

function createRevealUi(options: RevealOptions): RevealUi {
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	const gui = new Instance("ScreenGui");
	gui.Name = "PetHatchReveal";
	gui.ResetOnSpawn = false;
	gui.IgnoreGuiInset = true;
	gui.DisplayOrder = 1000;
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;

	const details = fullFrame("Details", WHITE, 5);
	details.Parent = gui;

	const flash = fullFrame("Flash", WHITE, 20);
	flash.Parent = gui;

	const unmount = mount(
		() => AutoOpenSwitch({ enabled: options.AutoOpen, onToggle: options.ToggleAuto }),
		gui,
	);

	gui.Parent = playerGui;
	return {
		Flash: flash,
		Details: details,
		Destroy: () => {
			if (unmount) unmount();
			gui.Destroy();
		},
	};
}

function createLabel(details: Frame, record: PetRecord, definition: PetDefinition, isNew: boolean, sizeFactor: number): { Anchor: Frame; Scale: UIScale } {
	const anchor = new Instance("Frame");
	anchor.Name = "PetLabel";
	anchor.AnchorPoint = new Vector2(0.5, 0);
	anchor.Size = UDim2.fromOffset(LABEL_SIZE.X * sizeFactor, LABEL_SIZE.Y * sizeFactor);
	anchor.BackgroundTransparency = 1;
	anchor.Visible = false;
	const scale = new Instance("UIScale");
	scale.Scale = 0;
	scale.Parent = anchor;

	if (isNew) {
		const badge = addText(anchor, "NewBadge", HATCH_TEXT.New, COLOR_NEW, 0, 21, 17, Theme.fonts.display);
		badge.Rotation = -6;
	}
	const variant = record.Variant ?? "Normal";
	const variantPrefix = variant === "Gold" ? "Golden" : variant;
	const hasVariant = variant !== "Normal";
	const hasShiny = record.Shiny === true;
	const nameY = isNew ? 19 : 0;
	addText(anchor, "PetName", definition.Name, WHITE, nameY, 31, 27, Theme.fonts.display);

	const goldGradient = new ColorSequence([
		new ColorSequenceKeypoint(0, Color3.fromRGB(255, 250, 190)),
		new ColorSequenceKeypoint(0.5, Color3.fromRGB(255, 218, 105)),
		new ColorSequenceKeypoint(1, Color3.fromRGB(220, 145, 25)),
	]);
	const shinyGradient = new ColorSequence([
		new ColorSequenceKeypoint(0, Color3.fromRGB(245, 255, 255)),
		new ColorSequenceKeypoint(0.5, Color3.fromRGB(130, 225, 255)),
		new ColorSequenceKeypoint(1, Color3.fromRGB(180, 145, 255)),
	]);
	let detailY = nameY + 31;
	if (hasShiny) {
		const shinyLabel = addText(anchor, "ShinyLabel", "Shiny", WHITE, detailY, 17, 15, Theme.fonts.bold);
		const gradient = new Instance("UIGradient");
		gradient.Color = shinyGradient;
		gradient.Rotation = 0;
		gradient.Parent = shinyLabel;
		detailY += 16;
	}
	if (hasVariant) {
		const variantLabel = addText(anchor, "VariantLabel", variantPrefix, WHITE, detailY, 18, 16, Theme.fonts.bold);
		if (variant === "Rainbow") Rainbow.Apply(variantLabel);
		else if (variant === "Gold") {
			const gradient = new Instance("UIGradient");
			gradient.Color = goldGradient;
			gradient.Rotation = 0;
			gradient.Parent = variantLabel;
		}
		detailY += 17;
	}

	const accent = Theme.rarity[definition.Rarity];
	const rarityText = string.sub(definition.Rarity, 1, 1).upper() + string.sub(definition.Rarity, 2).lower();
	const typeLabel = addText(anchor, "PetType", rarityText, accent, detailY, 18, 15, Theme.fonts.bold);

	const countBadge = new Instance("TextLabel");
	countBadge.Name = "CountBadge";
	countBadge.AnchorPoint = new Vector2(1, 0);
	countBadge.Position = new UDim2(1, 3, 0, -5);
	countBadge.Size = UDim2.fromOffset(58, 28);
	countBadge.BackgroundTransparency = 1;
	countBadge.BorderSizePixel = 0;
	countBadge.Text = "";
	countBadge.TextColor3 = WHITE;
	countBadge.TextSize = 19;
	countBadge.FontFace = Theme.fonts.display;
	countBadge.Visible = false;
	countBadge.ZIndex = 8;
	const countStroke = new Instance("UIStroke");
	countStroke.Color = Theme.colors.textOutline;
	countStroke.Thickness = 2;
	countStroke.Parent = countBadge;
	countBadge.Parent = anchor;
	const rarityGradient = new Instance("UIGradient");
	rarityGradient.Color = new ColorSequence([
		new ColorSequenceKeypoint(0, accent.Lerp(WHITE, 0.78)),
		new ColorSequenceKeypoint(0.48, accent.Lerp(WHITE, 0.48)),
		new ColorSequenceKeypoint(1, accent.Lerp(WHITE, 0.16)),
	]);
	rarityGradient.Rotation = 90;
	rarityGradient.Parent = typeLabel;

	anchor.Parent = details;
	return { Anchor: anchor, Scale: scale };
}

// ---------------------------------------------------------------------------
// Egg model, cracks and shell fragments
// ---------------------------------------------------------------------------
function buildEggModel(egg: EggDefinition, detailed: boolean): Model {
	const model = new Instance("Model");
	model.Name = "LocalEgg";

	const body = new Instance("Part");
	body.Name = "Body";
	body.Shape = Enum.PartType.Ball;
	body.Size = EGG_WORLD_LAYOUT.Size;
	body.CFrame = CFrame.identity;
	body.Anchored = true;
	body.CanCollide = false;
	body.CanTouch = false;
	body.CanQuery = false;
	body.CastShadow = false;
	body.Parent = model;
	model.PrimaryPart = body;
	addEggDecor(body, egg, model, detailed ? "Full" : "Simple");
	return model;
}
function emitBurst(parent: Instance, position: Vector3, color: Color3, count: number): BasePart {
	const holder = new Instance("Part");
	holder.Name = "PetHatchBurst";
	holder.Size = new Vector3(0.2, 0.2, 0.2);
	holder.Transparency = 1;
	holder.Anchored = true;
	holder.CanCollide = false;
	holder.CanTouch = false;
	holder.CanQuery = false;
	holder.CastShadow = false;
	holder.Position = position;
	holder.Parent = parent;

	const emitter = new Instance("ParticleEmitter");
	emitter.Rate = 0;
	emitter.Lifetime = new NumberRange(0.55, 1);
	emitter.Speed = new NumberRange(12, 24);
	emitter.SpreadAngle = new Vector2(180, 180);
	emitter.Size = new NumberSequence([new NumberSequenceKeypoint(0, 0.6), new NumberSequenceKeypoint(1, 0)]);
	emitter.Color = new ColorSequence(color, WHITE);
	emitter.LightEmission = 0.8;
	emitter.Acceleration = new Vector3(0, -30, 0);
	emitter.Drag = 2;
	emitter.Rotation = new NumberRange(0, 360);
	emitter.RotSpeed = new NumberRange(-240, 240);
	emitter.Parent = holder;
	emitter.Emit(count);

	const flash = new Instance("Part");
	flash.Name = "BurstFlash";
	flash.Shape = Enum.PartType.Ball;
	flash.Size = new Vector3(0.2, 0.2, 0.2);
	flash.CFrame = CFrame.lookAt(position, position.add(Vector3.zAxis));
	flash.Color = WHITE;
	flash.Material = Enum.Material.Neon;
	flash.Transparency = 0.08;
	flash.Anchored = true;
	flash.CanCollide = false;
	flash.CanTouch = false;
	flash.CanQuery = false;
	flash.CastShadow = false;
	flash.Parent = holder;
	return holder;
}

function addRarityParticles(model: Model) {
	const primary = model.PrimaryPart;
	if (!primary) return;
	const stars = new Instance("ParticleEmitter");
	stars.Name = "HatchRarityStars";
	stars.Texture = "rbxasset://textures/particles/sparkles_main.dds";
	stars.Rate = 4;
	stars.Lifetime = new NumberRange(0.7, 1.1);
	stars.Speed = new NumberRange(0.4, 1.1);
	stars.SpreadAngle = new Vector2(180, 180);
	stars.Size = new NumberSequence([new NumberSequenceKeypoint(0, 0.3), new NumberSequenceKeypoint(1, 0)]);
	stars.LightEmission = 1;
	stars.Rotation = new NumberRange(0, 360);
	stars.RotSpeed = new NumberRange(-65, 65);
	stars.Color = new ColorSequence(Color3.fromRGB(255, 235, 145), Color3.fromRGB(255, 255, 255));
	stars.Parent = primary;
}

function emitShellFragments(parent: Instance, position: Vector3, color: Color3) {
	for (let i = 0; i < 3; i++) {
		const angle = (math.pi * 2 * i) / 3;
		const direction = new Vector3(math.cos(angle), 0.55 + 0.12 * i, math.sin(angle)).Unit;
		const fragment = new Instance("Part");
		fragment.Name = "EggShellFragment";
		fragment.Shape = Enum.PartType.Wedge;
		fragment.Size = new Vector3(0.55, 0.42, 0.2);
		fragment.Color = color;
		fragment.Material = Enum.Material.SmoothPlastic;
		fragment.CFrame = CFrame.lookAt(position, position.add(direction));
		fragment.Anchored = false;
		fragment.CanCollide = false;
		fragment.CanTouch = false;
		fragment.CanQuery = false;
		fragment.Massless = true;
		fragment.CastShadow = false;
		fragment.Parent = parent;
		fragment.AssemblyLinearVelocity = direction.mul(15).add(new Vector3(0, 7, 0));
		fragment.AssemblyAngularVelocity = new Vector3(5 + i, 8 - i, 6 + i);
	}
}

// ---------------------------------------------------------------------------
// Reveal
// ---------------------------------------------------------------------------
/** Plays the egg opening for `records` in front of the camera. Yields until it has finished. */
export function revealPets(egg: EggDefinition, records: PetRecord[], options: RevealOptions) {
	const camera = Workspace.CurrentCamera;
	if (!camera || records.size() === 0) return;

	const total = records.size();
	const batchLabelSizeFactor = math.clamp(1.3 - (total - 1) * 0.035, 0.88, 1.3);
	const timing = options.Fast ? HATCH_TIMING.Fast : HATCH_TIMING.Normal;
	const stagger = total > 1 ? math.min(timing.Stagger, HATCH_LAYOUT.MaxStaggerSeconds / (total - 1)) : 0;

	// The best result of the batch decides how dramatic the shared effects are.
	let batchRarity: PetRarity = "Common";
	for (const record of records) {
		const definition = getPet(record.PetId);
		if (!definition) continue;
		const rarity = hatchEffectRarity(definition.Rarity, record.Variant, record.Shiny);
		if (rarityRank(rarity) > rarityRank(batchRarity)) batchRarity = rarity;
	}
	const batch = HATCH_EMPHASIS[batchRarity];

	// Camera-space layout uses the actual visible plane at a fixed depth.
	const baseFov = camera.FieldOfView;
	const aspect = camera.ViewportSize.X / math.max(camera.ViewportSize.Y, 1);
	const depth = HATCH_LAYOUT.Depth;
	const visibleHeight = 2 * depth * math.tan(math.rad(baseFov) / 2);
	const visibleWidth = visibleHeight * aspect;
	const safeWidth = visibleWidth * 0.82;
	const safeHeight = visibleHeight * 0.72;
	const makeGrid = (count: number) => {
		const columns = count <= 3 ? count : math.clamp(math.ceil(math.sqrt(count * aspect * 0.85)), 1, 11);
		const rows = math.ceil(count / columns);
		const cellSize = math.min(safeWidth / columns, safeHeight / rows);
		const gap = cellSize * 0.18;
		const modelSize = math.min(cellSize * 0.78, MAX_MODEL_SIZE);
		const pitch = cellSize;
		const cell = (index: number) => {
			const row = math.floor(index / columns);
			const itemsInRow = math.min(columns, count - row * columns);
			const col = index % columns;
			return new Vector3(
				(col - (itemsInRow - 1) / 2) * pitch,
				((rows - 1) / 2 - row) * pitch,
				-depth,
			);
		};
		return { columns, rows, cellSize, modelSize, cell };
	};
	const grid = makeGrid(total);
	const cellOf = grid.cell;
	const layoutSize = EGG_WORLD_LAYOUT.Size;
	const eggScale = grid.modelSize / math.max(layoutSize.X, layoutSize.Y, layoutSize.Z);
	const petTargetSize = grid.modelSize;

	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	const hiddenGuis: Array<{ Gui: ScreenGui | BillboardGui; Enabled: boolean }> = [];
	for (const child of playerGui.GetDescendants()) {
		if (child.IsA("ScreenGui") || child.IsA("BillboardGui")) {
			hiddenGuis.push({ Gui: child, Enabled: child.Enabled });
			child.Enabled = false;
		}
	}
	const ui = createRevealUi(options);
	const eggs: Egg[] = [];
	const pets: HatchedPet[] = [];
	const bursts: BasePart[] = [];
	const hatchModels = new Instance("Folder");
	hatchModels.Name = "PetHatchModels";
	hatchModels.Parent = camera;
	const hiddenParts = new Map<BasePart, number>();
	let lastOcclusionCheck = 0;
	const raycastParams = new RaycastParams();
	raycastParams.FilterType = Enum.RaycastFilterType.Exclude;
	const excluded: Instance[] = [hatchModels];
	const character = Players.LocalPlayer.Character;
	if (character) excluded.push(character);
	raycastParams.FilterDescendantsInstances = excluded;
	const frameHook = (current: Camera) => {
		hatchModels.Parent = current;
	};
	const hideOccluders = (target: Vector3) => {
		const now = os.clock();
		if (now - lastOcclusionCheck < 0.075) return;
		lastOcclusionCheck = now;
		const origin = Workspace.CurrentCamera?.CFrame.Position;
		if (!origin) return;
		const direction = target.sub(origin);
		if (direction.Magnitude <= 0.1) return;
		for (let hitIndex = 0; hitIndex < 8; hitIndex++) {
			const result = Workspace.Raycast(origin, direction, raycastParams);
			if (!result) break;
			const hit = result.Instance;
			if (hit.IsA("BasePart") && !hiddenParts.has(hit)) {
				hiddenParts.set(hit, hit.LocalTransparencyModifier);
				hit.LocalTransparencyModifier = 1;
			}
			excluded.push(hit);
			raycastParams.FilterDescendantsInstances = excluded;
		}
	};

	const placeEgg = (entry: Egg, current: Camera, offset: Vector3, scale: number, roll: number, pitch: number) => {
		const world = current.CFrame.PointToWorldSpace(entry.Cell.add(offset));
		hideOccluders(world);
		entry.Model.ScaleTo(math.max(0.02, eggScale * scale));
		entry.Model.PivotTo(CFrame.lookAt(world, current.CFrame.Position).mul(CFrame.Angles(pitch, 0, roll)));
	};

	const placePet = (pet: HatchedPet, current: Camera, yaw: number, bob: number, scale: number) => {
		const world = current.CFrame.PointToWorldSpace(pet.Cell.add(new Vector3(0, bob, 0)));
		hideOccluders(world);
		pet.Model.ScaleTo(math.max(0.02, pet.BaseScale * scale));
		const towardCamera = current.CFrame.Position.sub(world).Unit;
		const facing = CFrame.fromAxisAngle(current.CFrame.UpVector, yaw).VectorToWorldSpace(towardCamera);
		const facingFrame = CFrame.lookAt(Vector3.zero, facing);
		const frontCorrection = pet.Model.GetAttribute("PetFrontCorrection") === true
			? CFrame.Angles(0, math.pi, 0)
			: CFrame.identity;
		// Model:ScaleTo already scales the pivot-to-bounds offset.
		const pivotOffset = facingFrame.mul(frontCorrection).VectorToWorldSpace(pet.CenterOffset);
		setPetFacing(pet.Model, world.sub(pivotOffset), facing);
	};

	const placeLabel = (pet: HatchedPet, current: Camera, visible: boolean) => {
		if (!pet.Anchor) return;
		const [bounds, size] = pet.Model.GetBoundingBox();
		const bottom = bounds.Position.sub(new Vector3(0, size.Y * 0.5, 0));
		const [point, onScreen] = current.WorldToViewportPoint(bottom);
		const petDepth = math.max(0.1, -pet.Cell.Z);
		const cellWidth = current.ViewportSize.X * pet.CellSize / (2 * petDepth * math.tan(math.rad(current.FieldOfView) / 2) * aspect);
		pet.Anchor.Size = UDim2.fromOffset(math.max(64, math.min(LABEL_SIZE.X * 1.7, cellWidth * 0.96)), pet.Anchor.Size.Y.Offset);
		pet.Anchor.Visible = visible && onScreen && point.Z > 0;
		pet.Anchor.Position = UDim2.fromOffset(point.X, point.Y + 4);
	};

	try {
		// -- Entrance: eggs drop in and scale up -------------------------------
		const detailed = total <= HATCH_LAYOUT.MaxDetailedEggs;
		for (let i = 0; i < total; i++) {
			const model = buildEggModel(egg, detailed);
			model.ScaleTo(eggScale * 0.05);
			model.Parent = hatchModels;
			eggs.push({ Model: model, Cell: cellOf(i) });
		}

		let ok = runPhase(timing.Entrance + stagger * (total - 1), frameHook, (_t, elapsed, current) => {
			for (let i = 0; i < eggs.size(); i++) {
				const progress = clamp01((elapsed - i * stagger) / timing.Entrance);
				const rise = -4 * (1 - easeOutBack(progress, 0.22));
				const scale = math.max(0.02, easeOutBack(progress, 0.22));
				placeEgg(eggs[i], current, new Vector3(0, rise, 0), scale, 0, 0);
			}
		});
		if (!ok) return;

		// -- Egg wobble: six increasingly fast side-to-side swings -----------------
		const wobbleDuration = options.Fast ? 0.72 : 1.2;
		ok = runPhase(wobbleDuration, frameHook, (t, elapsed, current) => {
			const frequency = 12 + 23 * t;
			const amplitude = math.rad(8 + 16 * t);
			const roll = math.sin(elapsed * frequency) * amplitude;
			const squash = elapsed >= wobbleDuration - 0.08
				? 1 - 0.15 * easeOutCubic(clamp01((elapsed - (wobbleDuration - 0.08)) / 0.08))
				: 1;
			for (const entry of eggs) placeEgg(entry, current, Vector3.zero, squash, roll, 0);
		});
		if (!ok) return;

		// -- Burst: shells fly apart, pets pop out ----------------------------------
		const burstCamera = Workspace.CurrentCamera;
		if (!burstCamera) return;
		playSound("Burst");
		playSound("Reveal");
		if (rarityRank(batchRarity) >= rarityRank("Epic")) playSound("Rare");

		const particlesPerEgg = math.clamp(math.floor(HATCH_VFX.BurstParticleBudget / total), 2, HATCH_VFX.BurstParticlesPerEgg);
		for (const entry of eggs) {
			const origin = entry.Model.GetPivot().Position;
			bursts.push(emitBurst(hatchModels, origin, egg.Color, particlesPerEgg));
			emitShellFragments(hatchModels, origin, egg.Color);
			entry.Model.Destroy();
		}
		eggs.clear();

		for (let i = 0; i < total; i++) {
			const record = records[i];
			const definition = getPet(record.PetId);
			const model = createPetModel(record.PetId, record.Variant);
			preparePet(model);
			fitToSize(model, petTargetSize);
			applyLook(model, { Variant: record.Variant ?? "Normal", Shiny: record.Shiny === true });
			const effectRarity = definition ? hatchEffectRarity(definition.Rarity, record.Variant, record.Shiny) : "Common";
			const effect = HATCH_EMPHASIS[effectRarity];
			addHighlight(model, true, REVEAL_HIGHLIGHT_LIMIT);
			if (definition?.Rarity === "Legendary") addRarityParticles(model);

			const [bounds] = model.GetBoundingBox();
			const centerOffset = model.GetPivot().PointToObjectSpace(bounds.Position);
			const label = definition ? createLabel(ui.Details, record, definition, options.IsNew(record), batchLabelSizeFactor) : undefined;
			const pet: HatchedPet = {
				Model: model,
				BaseScale: model.GetScale(),
				CenterOffset: centerOffset,
				Effect: effect,
				Cell: cellOf(i),
				CellSize: grid.cellSize,
				Phase: i * 1.3,
				LabelShown: false,
				Anchor: label?.Anchor,
				AnchorScale: label?.Scale,
			};
			model.ScaleTo(math.max(0.02, pet.BaseScale * 0.02));
			model.Parent = hatchModels;
			pets.push(pet);
		}

		ok = runPhase(timing.Pop + stagger * (total - 1), frameHook, (_t, elapsed, current) => {
			const flashIn = easeOutCubic(clamp01(elapsed / 0.055));
			const flashOut = 1 - easeOutCubic(clamp01(elapsed / HATCH_VFX.FlashSeconds));
			const flashStrength = flashIn * flashOut * HATCH_VFX.FlashOpacity * batch.Flash;
			ui.Flash.BackgroundColor3 = batchRarity === "Common" ? WHITE : Theme.rarity[batchRarity];
			ui.Flash.BackgroundTransparency = 1 - flashStrength;
			for (const holder of bursts) {
				const flash = holder.FindFirstChild("BurstFlash");
				if (flash && flash.IsA("BasePart")) {
					const burstProgress = clamp01(elapsed / 0.15);
					flash.Size = new Vector3(0.2, 0.2, 0.2).Lerp(new Vector3(4, 4, 4), easeOutCubic(burstProgress));
					flash.Transparency = burstProgress;
				}
			}
			const punchIn = easeOutCubic(clamp01(elapsed / 0.09));
			const punchOut = 1 - easeOutCubic(clamp01(elapsed / HATCH_VFX.FovRecoverSeconds));
			current.FieldOfView = baseFov - batch.FovPunch * punchIn * punchOut;
			for (let i = 0; i < pets.size(); i++) {
				const pet = pets[i];
				const progress = clamp01((elapsed - i * stagger) / timing.Pop);
				const eased = easeOutCubic(progress);
				const rise = -1.25 * (1 - eased);
				const scale = 0.58 + 0.42 * easeOutBack(progress, pet.Effect.PopOvershoot + 0.08);
				const turn = (1 - eased) * math.pi * 0.7;
				placePet(pet, current, turn, rise, scale);
				placeLabel(pet, current, false);
			}
		});
		if (!ok) return;
		burstCamera.FieldOfView = baseFov;

		// Only show the individual-results stage when at least one result repeats.
		const seenKeys: string[] = [];
		let hasDuplicates = false;
		for (const record of records) {
			const key = `${record.PetId}:${record.Variant ?? "Normal"}:${record.Shiny === true}`;
			if (seenKeys.includes(key)) {
				hasDuplicates = true;
				break;
			}
			seenKeys.push(key);
		}

		// -- Stage one: show every rolled pet separately --------------------------
		if (hasDuplicates) {
			ok = runPhase(options.Fast ? timing.IndividualHold : math.max(timing.IndividualHold, 0.62), frameHook, (_t, elapsed, current) => {
				ui.Flash.BackgroundTransparency = 1;
				for (const pet of pets) {
					placePet(pet, current, 0, 0, 1);
					if (pet.AnchorScale) pet.AnchorScale.Scale = 0;
					placeLabel(pet, current, false);
				}
			});
			if (!ok) return;
		}

		// Group identical results only for the second visual stage; the records remain untouched.
		const groups: Array<{ Key: string; Members: HatchedPet[]; Record: PetRecord; Definition?: PetDefinition }> = [];
		for (let i = 0; i < pets.size(); i++) {
			const record = records[i];
			const key = `${record.PetId}:${record.Variant ?? "Normal"}:${record.Shiny === true}`;
			let group: { Key: string; Members: HatchedPet[]; Record: PetRecord; Definition?: PetDefinition } | undefined;
			for (let j = 0; j < groups.size(); j++) {
				if (groups[j].Key === key) {
					group = groups[j];
					break;
				}
			}
			if (!group) {
				group = { Key: key, Members: [], Record: record, Definition: getPet(record.PetId) };
				groups.push(group);
			}
			group.Members.push(pets[i]);
		}
		const groupGrid = makeGrid(groups.size());
		const groupCellOf = groupGrid.cell;

		const groupScaleFactor = groupGrid.modelSize / grid.modelSize;
		const groupStartCells: Vector3[][] = [];
		for (let i = 0; i < groups.size(); i++) {
			const cells: Vector3[] = [];
			for (let j = 0; j < groups[i].Members.size(); j++) cells.push(groups[i].Members[j].Cell);
			groupStartCells.push(cells);
		}

		// -- Stage two: identical pets converge into one enlarged result ----------
		ok = runPhase(timing.Combine, frameHook, (t, _elapsed, current) => {
			const eased = easeOutCubic(t);
			for (let i = 0; i < groups.size(); i++) {
				const group = groups[i];
				const target = groupCellOf(i);
				for (let j = 0; j < group.Members.size(); j++) {
					const pet = group.Members[j];
					pet.Cell = groupStartCells[i][j].Lerp(target, eased);
					const scale = j === 0 ? 1 + (groupScaleFactor - 1) * easeOutBack(t, 0.14) : 1 - eased;
					placePet(pet, current, (1 - eased) * 0.35, 0, scale);
					if (pet.AnchorScale) pet.AnchorScale.Scale = j === 0 ? easeOutBack(eased, 0.12) : 0;
					placeLabel(pet, current, j === 0);
				}
			}
		});
		if (!ok) return;

		const groupedPets: HatchedPet[] = [];
		for (let i = 0; i < groups.size(); i++) {
			const group = groups[i];
			const representative = group.Members[0];
			for (let j = 1; j < group.Members.size(); j++) {
				const duplicate = group.Members[j];
				duplicate.Anchor?.Destroy();
				duplicate.Model.Destroy();
			}
			const countBadge = representative.Anchor?.FindFirstChild("CountBadge");
			if (countBadge && countBadge.IsA("TextLabel")) {
				countBadge.Visible = group.Members.size() > 1;
				if (group.Members.size() > 1) countBadge.Text = `x${group.Members.size()}`;
			}
			representative.Cell = groupCellOf(i);
			representative.CellSize = groupGrid.cellSize;
			representative.BaseScale *= groupScaleFactor;
			groupedPets.push(representative);
			representative.LabelShown = representative.Anchor !== undefined;
		}
		pets.clear();
		for (const pet of groupedPets) pets.push(pet);

		// -- Final hold: grouped results hover with their names and counts ---------
		ok = runPhase(timing.Hold + batch.HoldBonus, frameHook, (_t, elapsed, current) => {
						const settle = 1 + 0.035 * math.sin(math.min(1, elapsed / 0.42) * math.pi);
			for (const pet of pets) {
				placePet(pet, current, 0, 0, settle);
				if (pet.AnchorScale) {
					const pump = math.sin(math.pi * clamp01(elapsed / 0.42));
					pet.AnchorScale.Scale = 1 + 0.15 * pump;
				}
				placeLabel(pet, current, true);
			}
		});
		if (!ok) return;

		// -- Exit: pets shrink and drop toward the inventory ---------------------
		runPhase(timing.Exit, frameHook, (t, _elapsed, current) => {
			const eased = easeInCubic(t);
			for (const pet of pets) {
				placePet(pet, current, -0.18 * eased, -HATCH_VFX.ExitDrop * easeInCubic(t), 1 - eased);
				if (pet.AnchorScale) pet.AnchorScale.Scale = 1 - easeOutCubic(t);
				placeLabel(pet, current, t < HATCH_VFX.LabelDelay);
			}
		});
	} finally {
		const current = Workspace.CurrentCamera;
		if (current) current.FieldOfView = baseFov;
		for (const entry of eggs) entry.Model.Destroy();
		for (const pet of pets) pet.Model.Destroy();
		for (const holder of bursts) holder.Destroy();
		for (const [part, transparency] of hiddenParts) {
			if (part.Parent) part.LocalTransparencyModifier = transparency;
		}
		hatchModels.Destroy();
		ui.Destroy();
		for (const entry of hiddenGuis) {
			if (entry.Gui.Parent) entry.Gui.Enabled = entry.Enabled;
		}
	}
}
