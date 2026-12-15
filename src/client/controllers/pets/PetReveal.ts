import { Players, RunService, SoundService, Workspace } from "@rbxts/services";
import { mount } from "@rbxts/vide";
import { EGG_WORLD_LAYOUT, EggDefinition, PetDefinition, PetRarity, getPet, rarityRank } from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import {
	HATCH_EMPHASIS, HATCH_LAYOUT, HATCH_LIGHTS, HATCH_PET_LIGHT, HATCH_SOUNDS, HATCH_SOUND_VOLUME, HATCH_TEXT, HATCH_TIMING,
	HATCH_VFX, HatchEmphasis, HatchLightDef, HatchSoundName, hatchColumns, hatchEffectRarity, hatchEggStuds,
} from "shared/config/Hatching";
import { addEggDecor } from "shared/utils/EggBuilder";
import { AutoOpenSwitch } from "client/ui/components/AutoOpenSwitch";
import { Theme } from "client/ui/theme/Theme";
import {
	REVEAL_HIGHLIGHT_LIMIT, addHighlight, applyVariantOverlay, createPetModel, fitToSize, getExtents, getPrimary, preparePet, setPetFacing, variantColor,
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
	Body: BasePart;
	Cell: Vector3;
	/** Glowing crack segments, one list per stage. */
	Cracks: BasePart[][];
	ShownStages: number;
	Light: PointLight;
	BaseColor: Color3;
	Phase: number;
}
interface HatchedPet {
	Model: Model;
	BaseScale: number;
	Effect: HatchEmphasis;
	Cell: Vector3;
	Phase: number;
	Anchor?: Frame;
	AnchorScale?: UIScale;
	LabelShown: boolean;
}
interface Shard {
	Part: BasePart;
	/** Camera-space velocity. */
	Velocity: Vector3;
	Spin: Vector3;
	Rotation: CFrame;
	Position: Vector3;
	Age: number;
}
interface RigLight {
	Holder: BasePart;
	Def: HatchLightDef;
}
interface RevealUi {
	Flash: Frame;
	Details: Frame;
	Destroy: () => void;
}

const WHITE = Color3.fromRGB(255, 255, 255);
const COLOR_NEW = Color3.fromRGB(255, 225, 90);
const COLOR_CRACK = Color3.fromRGB(255, 244, 190);
const LABEL_SIZE = new Vector2(240, 84);
const SHARD_GRAVITY = new Vector3(0, -HATCH_VFX.ShardGravity, 0);

/** Crack polylines in the egg's front-face space: x and y in -1..1 (1 = the edge of the shell). One path per stage. */
const CRACK_PATHS: readonly (readonly Vector2[])[] = [
	[new Vector2(0.05, 0.92), new Vector2(-0.18, 0.64), new Vector2(0.1, 0.42), new Vector2(-0.22, 0.2), new Vector2(-0.04, -0.04)],
	[new Vector2(0.5, 0.72), new Vector2(0.24, 0.46), new Vector2(0.42, 0.22), new Vector2(0.14, 0), new Vector2(0.3, -0.28)],
	[new Vector2(-0.62, 0.22), new Vector2(-0.36, -0.04), new Vector2(-0.56, -0.3), new Vector2(-0.22, -0.52), new Vector2(-0.38, -0.78)],
];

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
function randomRange(minimum: number, maximum: number): number {
	return minimum + math.random() * (maximum - minimum);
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

function createLabel(details: Frame, record: PetRecord, definition: PetDefinition, count: number, isNew: boolean): { Anchor: Frame; Scale: UIScale } {
	const anchor = new Instance("Frame");
	anchor.Name = "PetLabel";
	anchor.AnchorPoint = new Vector2(0.5, 0);
	anchor.Size = UDim2.fromOffset(LABEL_SIZE.X, LABEL_SIZE.Y);
	anchor.BackgroundTransparency = 1;
	anchor.Visible = false;
	const scale = new Instance("UIScale");
	scale.Scale = 0;
	scale.Parent = anchor;

	if (isNew) addText(anchor, "NewBadge", HATCH_TEXT.New, COLOR_NEW, 0, 22, 22, Theme.fonts.display);
	addText(anchor, "PetName", `${definition.Name} x${count}`, WHITE, 22, 32, 28, Theme.fonts.display);

	const tags: string[] = [];
	if (record.Variant !== "Normal") tags.push(string.upper(record.Variant));
	if (record.Shiny) tags.push("SHINY");
	tags.push(string.upper(definition.Rarity));
	const accent = record.Variant !== "Normal" ? variantColor(record.Variant) : Theme.rarity[definition.Rarity];
	addText(anchor, "PetType", tags.join(" • "), accent, 56, 22, 18, Theme.fonts.bold);

	anchor.Parent = details;
	return { Anchor: anchor, Scale: scale };
}

// ---------------------------------------------------------------------------
// Lighting
// ---------------------------------------------------------------------------
function createLightRig(camera: Camera): RigLight[] {
	const rig: RigLight[] = [];
	for (const def of HATCH_LIGHTS) {
		const holder = new Instance("Part");
		holder.Name = "PetHatchLight";
		holder.Size = new Vector3(0.2, 0.2, 0.2);
		holder.Transparency = 1;
		holder.Anchored = true;
		holder.CanCollide = false;
		holder.CanTouch = false;
		holder.CanQuery = false;
		holder.CastShadow = false;
		const light = new Instance("PointLight");
		light.Color = def.Color;
		light.Brightness = def.Brightness;
		light.Range = def.Range;
		light.Shadows = false;
		light.Parent = holder;
		holder.Parent = camera;
		rig.push({ Holder: holder, Def: def });
	}
	return rig;
}

function updateLightRig(rig: RigLight[], camera: Camera, gridDepth: number) {
	for (const entry of rig) {
		const offset = entry.Def.Offset;
		const z = entry.Def.BehindGrid ? -gridDepth + offset.Z : offset.Z;
		entry.Holder.CFrame = camera.CFrame.mul(new CFrame(offset.X, offset.Y, z));
	}
}

// ---------------------------------------------------------------------------
// Egg model, cracks and shell fragments
// ---------------------------------------------------------------------------
function buildEggModel(egg: EggDefinition, detailed: boolean, cracked: boolean): { Model: Model; Body: BasePart; Cracks: BasePart[][] } {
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

	const stages: BasePart[][] = [];
	if (cracked) {
		const radii = body.Size.div(2);
		const thickness = math.max(0.06, radii.X * 0.07);
		for (const path of CRACK_PATHS) {
			const points: Vector3[] = [];
			for (const point of path) {
				// Sit the line on the front of the shell (-Z faces the camera).
				const depthFactor = math.sqrt(math.max(0.02, 1 - point.X * point.X - point.Y * point.Y));
				points.push(new Vector3(point.X * radii.X, point.Y * radii.Y, -radii.Z * depthFactor * 1.01));
			}
			const segments: BasePart[] = [];
			for (let i = 0; i < points.size() - 1; i++) {
				const from = points[i];
				const to = points[i + 1];
				const part = new Instance("Part");
				part.Name = "Crack";
				part.Size = new Vector3(thickness, thickness, from.sub(to).Magnitude + thickness);
				part.CFrame = body.CFrame.mul(CFrame.lookAt(from.add(to).div(2), to));
				part.Material = Enum.Material.Neon;
				part.Color = COLOR_CRACK;
				part.Transparency = 1;
				part.Anchored = true;
				part.CanCollide = false;
				part.CanTouch = false;
				part.CanQuery = false;
				part.CastShadow = false;
				part.Parent = model;
				segments.push(part);
			}
			stages.push(segments);
		}
	}
	return { Model: model, Body: body, Cracks: stages };
}

function spawnShards(parent: Instance, egg: EggDefinition, position: Vector3, eggStuds: number, count: number, shards: Shard[]) {
	const light = egg.Color.Lerp(WHITE, 0.4);
	const dark = egg.Color.Lerp(Color3.fromRGB(0, 0, 0), 0.2);
	for (let i = 0; i < count; i++) {
		const size = eggStuds * randomRange(0.14, 0.3);
		const part = new Instance("Part");
		part.Name = "EggShard";
		part.Shape = Enum.PartType.Ball;
		part.Size = new Vector3(size, size * randomRange(0.3, 0.6), size * randomRange(0.7, 1));
		part.Color = i % 3 === 0 ? light : i % 3 === 1 ? egg.Color : dark;
		part.Material = Enum.Material.SmoothPlastic;
		part.Anchored = true;
		part.CanCollide = false;
		part.CanTouch = false;
		part.CanQuery = false;
		part.CastShadow = false;
		part.Parent = parent;
		const direction = new Vector3(randomRange(-1, 1), randomRange(-0.2, 1), randomRange(-1, 1)).Unit;
		shards.push({
			Part: part,
			Velocity: direction.mul(randomRange(HATCH_VFX.ShardSpeedMin, HATCH_VFX.ShardSpeedMax)),
			Spin: new Vector3(randomRange(-9, 9), randomRange(-9, 9), randomRange(-9, 9)),
			Rotation: CFrame.Angles(randomRange(0, 6), randomRange(0, 6), randomRange(0, 6)),
			Position: position,
			Age: 0,
		});
	}
}

function updateShards(shards: Shard[], camera: Camera, deltaTime: number) {
	for (let i = shards.size() - 1; i >= 0; i--) {
		const shard = shards[i];
		shard.Age += deltaTime;
		if (shard.Age >= HATCH_VFX.ShardLifetime) {
			shard.Part.Destroy();
			shards.remove(i);
			continue;
		}
		shard.Velocity = shard.Velocity.add(SHARD_GRAVITY.mul(deltaTime));
		shard.Position = shard.Position.add(camera.CFrame.VectorToWorldSpace(shard.Velocity).mul(deltaTime));
		shard.Rotation = shard.Rotation.mul(CFrame.Angles(shard.Spin.X * deltaTime, shard.Spin.Y * deltaTime, shard.Spin.Z * deltaTime));
		shard.Part.CFrame = new CFrame(shard.Position).mul(shard.Rotation);
		shard.Part.Transparency = clamp01((shard.Age / HATCH_VFX.ShardLifetime - 0.55) / 0.45);
	}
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
	return holder;
}

function addPetGlow(pet: Model, color: Color3, sparkles: number) {
	const primary = getPrimary(pet);
	if (!primary) return;
	const light = new Instance("PointLight");
	light.Name = "HatchPetLight";
	light.Color = color;
	light.Range = HATCH_PET_LIGHT.Range;
	light.Brightness = HATCH_PET_LIGHT.BaseBrightness + sparkles * HATCH_PET_LIGHT.PerSparkle;
	light.Shadows = false;
	light.Parent = primary;
	if (sparkles <= 0) return;

	const emitter = new Instance("ParticleEmitter");
	emitter.Name = "HatchSparkles";
	emitter.Rate = sparkles;
	emitter.Lifetime = new NumberRange(0.6, 1.1);
	emitter.Speed = new NumberRange(1.5, 4);
	emitter.SpreadAngle = new Vector2(180, 180);
	emitter.Size = new NumberSequence([new NumberSequenceKeypoint(0, 0.45), new NumberSequenceKeypoint(1, 0)]);
	emitter.LightEmission = 1;
	emitter.Color = new ColorSequence(color);
	emitter.Parent = primary;
}

// ---------------------------------------------------------------------------
// Reveal
// ---------------------------------------------------------------------------
/** Plays the egg opening for `records` in front of the camera. Yields until it has finished. */
export function revealPets(egg: EggDefinition, records: PetRecord[], options: RevealOptions) {
	const camera = Workspace.CurrentCamera;
	if (!camera || records.size() === 0) return;

	const total = records.size();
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

	// Grid in camera space, sized so the whole batch fits on any screen shape.
	const baseFov = camera.FieldOfView;
	const aspect = camera.ViewportSize.X / math.max(camera.ViewportSize.Y, 1);
	const columns = hatchColumns(total, aspect);
	const rows = math.ceil(total / columns);
	const eggStuds = hatchEggStuds(total);
	const spacing = eggStuds * HATCH_LAYOUT.SpacingFactor;
	const halfTan = math.tan(math.rad(baseFov) / 2);
	const depth = math.max(
		HATCH_LAYOUT.Depth,
		(columns * spacing * HATCH_LAYOUT.EdgePadding) / (2 * halfTan * aspect),
		(rows * spacing * HATCH_LAYOUT.EdgePadding) / (2 * halfTan),
	);
	const cellOf = (index: number): Vector3 => {
		const row = math.floor(index / columns);
		const inRow = math.min(columns, total - row * columns);
		const column = index % columns;
		return new Vector3((column - (inRow - 1) / 2) * spacing, ((rows - 1) / 2 - row) * spacing, -depth);
	};
	const layoutSize = EGG_WORLD_LAYOUT.Size;
	const eggScale = eggStuds / math.max(layoutSize.X, layoutSize.Y, layoutSize.Z);

	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	const hiddenGuis: Array<{ Gui: ScreenGui | BillboardGui; Enabled: boolean }> = [];
	for (const child of playerGui.GetDescendants()) {
		if (child.IsA("ScreenGui") || child.IsA("BillboardGui")) {
			hiddenGuis.push({ Gui: child, Enabled: child.Enabled });
			child.Enabled = false;
		}
	}
	const ui = createRevealUi(options);
	const rig = createLightRig(camera);
	const eggs: Egg[] = [];
	const pets: HatchedPet[] = [];
	const bursts: BasePart[] = [];
	const shards: Shard[] = [];
	const frameHook = (current: Camera, deltaTime: number) => {
		updateLightRig(rig, current, depth);
		updateShards(shards, current, deltaTime);
	};

	const placeEgg = (entry: Egg, current: Camera, offset: Vector3, scale: number, roll: number, pitch: number) => {
		const world = current.CFrame.PointToWorldSpace(entry.Cell.add(offset));
		entry.Model.ScaleTo(math.max(0.02, eggScale * scale));
		entry.Model.PivotTo(CFrame.lookAt(world, current.CFrame.Position).mul(CFrame.Angles(pitch, 0, roll)));
	};

	const placePet = (pet: HatchedPet, current: Camera, yaw: number, bob: number, scale: number) => {
		const world = current.CFrame.PointToWorldSpace(pet.Cell.add(new Vector3(0, bob, 0)));
		pet.Model.ScaleTo(math.max(0.02, pet.BaseScale * scale));
		setPetFacing(pet.Model, world, current.CFrame.mul(CFrame.Angles(0, yaw, 0)).LookVector);
	};

	const placeLabel = (pet: HatchedPet, current: Camera, visible: boolean) => {
		if (!pet.Anchor) return;
		const pivot = pet.Model.GetPivot();
		const bottom = pivot.Position.sub(new Vector3(0, getExtents(pet.Model).Y * 0.58, 0));
		const [point, onScreen] = current.WorldToViewportPoint(bottom);
		pet.Anchor.Visible = visible && onScreen && point.Z > 0;
		pet.Anchor.Position = UDim2.fromOffset(point.X, point.Y + 6);
	};

	try {
		// -- Entrance: eggs drop in and scale up -------------------------------
		const detailed = total <= HATCH_LAYOUT.MaxDetailedEggs;
		const cracked = total <= HATCH_LAYOUT.MaxCrackedEggs;
		for (let i = 0; i < total; i++) {
			const built = buildEggModel(egg, detailed, cracked);
			built.Model.ScaleTo(eggScale * 0.05);
			built.Model.Parent = camera;
			const light = new Instance("PointLight");
			light.Brightness = 0;
			light.Range = HATCH_VFX.EggGlowRange;
			light.Color = COLOR_CRACK;
			light.Shadows = false;
			light.Parent = built.Body;
			eggs.push({
				Model: built.Model,
				Body: built.Body,
				Cell: cellOf(i),
				Cracks: built.Cracks,
				ShownStages: 0,
				Light: light,
				BaseColor: egg.Color,
				Phase: i * 2.399,
			});
		}

		let ok = runPhase(timing.Entrance + stagger * (total - 1), frameHook, (_t, elapsed, current) => {
			for (let i = 0; i < eggs.size(); i++) {
				const progress = clamp01((elapsed - i * stagger) / timing.Entrance);
				const rise = HATCH_LAYOUT.EggRise * (1 - easeOutCubic(progress));
				placeEgg(eggs[i], current, new Vector3(0, rise, 0), math.max(0.05, easeOutBack(progress, 0.1)), 0, 0);
			}
		});
		if (!ok) return;

		// -- Shake: faster and harder, cracks light up, the shell glows ---------
		const stageCount = CRACK_PATHS.size();
		playSound("Shake");
		let crackSoundStage = 0;
		ok = runPhase(timing.Shake, frameHook, (t, elapsed, current) => {
			const amplitude = HATCH_VFX.ShakeMinAngle + (HATCH_VFX.ShakeMaxAngle - HATCH_VFX.ShakeMinAngle) * math.pow(t, 1.8);
			const frequency = HATCH_VFX.ShakeMinFrequency + (HATCH_VFX.ShakeMaxFrequency - HATCH_VFX.ShakeMinFrequency) * t;
			const stage = math.min(math.floor(t * (stageCount + 1)), stageCount);
			current.FieldOfView = baseFov - HATCH_VFX.ShakePull * t;

			for (const entry of eggs) {
				const roll = amplitude * math.sin(elapsed * frequency + entry.Phase);
				const pitch = amplitude * 0.25 * math.sin(elapsed * frequency * 0.7 + entry.Phase);
				// Every crack makes the shell flex for an instant.
				let pulse = 0;
				for (let s = 1; s <= stageCount; s++) {
					const distance = math.abs(t - s / (stageCount + 1));
					if (distance < HATCH_VFX.PulseWindow) pulse = math.max(pulse, (1 - distance / HATCH_VFX.PulseWindow) * HATCH_VFX.PulseScale);
				}
				placeEgg(entry, current, Vector3.zero, 1 + pulse, roll, pitch);

				while (entry.ShownStages < stage) {
					const segments = entry.Cracks[entry.ShownStages];
					if (segments) for (const segment of segments) segment.Transparency = 0;
					entry.ShownStages++;
				}
				entry.Body.Color = entry.BaseColor.Lerp(WHITE, t * t * 0.5);
				entry.Light.Brightness = t * t * HATCH_VFX.EggGlow;
			}
			if (stage > crackSoundStage) {
				crackSoundStage = stage;
				playSound("Crack");
			}
		});
		if (!ok) return;

		// -- Burst: shells fly apart, pets pop out ----------------------------------
		const burstCamera = Workspace.CurrentCamera;
		if (!burstCamera) return;
		playSound("Burst");
		playSound("Reveal");
		if (rarityRank(batchRarity) >= rarityRank("Epic")) playSound("Rare");

		const particlesPerEgg = math.clamp(math.floor(HATCH_VFX.BurstParticleBudget / total), 2, HATCH_VFX.BurstParticlesPerEgg);
		const shardsPerEgg = math.clamp(math.floor(HATCH_VFX.ShardBudget / total), 2, HATCH_VFX.ShardsPerEgg);
		for (const entry of eggs) {
			const origin = entry.Model.GetPivot().Position;
			bursts.push(emitBurst(burstCamera, origin, egg.Color, particlesPerEgg));
			spawnShards(burstCamera, egg, origin, eggStuds, shardsPerEgg, shards);
			entry.Model.Destroy();
		}
		eggs.clear();

		for (let i = 0; i < total; i++) {
			const record = records[i];
			const definition = getPet(record.PetId);
			const model = createPetModel(record.PetId, record.Variant);
			preparePet(model);
			fitToSize(model, eggStuds * HATCH_LAYOUT.PetToEggRatio);
			applyVariantOverlay(model, record.Variant ?? "Normal");
			const effectRarity = definition ? hatchEffectRarity(definition.Rarity, record.Variant, record.Shiny) : "Common";
			const effect = HATCH_EMPHASIS[effectRarity];
			const accent = record.Variant !== "Normal" ? variantColor(record.Variant)
				: definition ? Theme.rarity[definition.Rarity] : variantColor("Normal");
			addHighlight(model, true, REVEAL_HIGHLIGHT_LIMIT);
			addPetGlow(model, accent, effect.Sparkles);

			const pet: HatchedPet = {
				Model: model,
				BaseScale: model.GetScale(),
				Effect: effect,
				Cell: cellOf(i),
				Phase: i * 1.3,
				LabelShown: false,
			};
			model.ScaleTo(math.max(0.02, pet.BaseScale * 0.02));
			model.Parent = burstCamera;
			pets.push(pet);
		}

		ok = runPhase(timing.Pop + stagger * (total - 1), frameHook, (_t, elapsed, current) => {
			const flashProgress = clamp01(elapsed / HATCH_VFX.FlashSeconds);
			ui.Flash.BackgroundTransparency = 1 - HATCH_VFX.FlashOpacity * batch.Flash * math.pow(1 - flashProgress, 2);
			current.FieldOfView = baseFov - batch.FovPunch * (1 - easeOutCubic(clamp01(elapsed / HATCH_VFX.FovRecoverSeconds)));
			for (let i = 0; i < pets.size(); i++) {
				const pet = pets[i];
				const progress = clamp01((elapsed - i * stagger) / timing.Pop);
				placePet(pet, current, (1 - easeOutCubic(progress)) * 2 * math.pi, 0, easeOutBack(progress, pet.Effect.PopOvershoot));
				placeLabel(pet, current, false);
			}
		});
		if (!ok) return;
		burstCamera.FieldOfView = baseFov;

		// -- Stage one: show every rolled pet separately --------------------------
		ok = runPhase(timing.IndividualHold, frameHook, (_t, elapsed, current) => {
			ui.Flash.BackgroundTransparency = 1;
			for (const pet of pets) {
				const bob = math.sin(elapsed * 2.2 + pet.Phase) * HATCH_VFX.HoverAmplitude;
				const sway = math.sin(elapsed * 1.3 + pet.Phase) * HATCH_VFX.SwayAmplitude;
				placePet(pet, current, sway, bob, 1);
			}
		});
		if (!ok) return;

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
		const groupRows = math.ceil(groups.size() / columns);
		const groupCellOf = (index: number): Vector3 => {
			const row = math.floor(index / columns);
			const inRow = math.min(columns, groups.size() - row * columns);
			const column = index % columns;
			return new Vector3((column - (inRow - 1) / 2) * spacing, ((groupRows - 1) / 2 - row) * spacing, -depth);
		};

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
					const scale = j === 0 ? 1 + 0.35 * easeOutBack(t, 0.12) : 1 - eased;
					placePet(pet, current, 0, 0, scale);
				}
			}
		});
		if (!ok) return;

		const groupedPets: HatchedPet[] = [];
		for (let i = 0; i < groups.size(); i++) {
			const group = groups[i];
			const representative = group.Members[0];
			for (let j = 1; j < group.Members.size(); j++) group.Members[j].Model.Destroy();
			representative.Cell = groupCellOf(i);
			representative.BaseScale *= 1.35;
			groupedPets.push(representative);
			if (group.Definition && groups.size() <= HATCH_LAYOUT.MaxLabeledPets) {
				const label = createLabel(ui.Details, group.Record, group.Definition, group.Members.size(), options.IsNew(group.Record));
				representative.Anchor = label.Anchor;
				representative.AnchorScale = label.Scale;
				representative.AnchorScale.Scale = 1;
				representative.LabelShown = true;
			}
		}
		pets.clear();
		for (const pet of groupedPets) pets.push(pet);

		// -- Final hold: grouped results hover with their names and counts ---------
		ok = runPhase(timing.Hold + batch.HoldBonus, frameHook, (_t, elapsed, current) => {
			for (const pet of pets) {
				const bob = math.sin(elapsed * 2.2 + pet.Phase) * HATCH_VFX.HoverAmplitude;
				const sway = math.sin(elapsed * 1.3 + pet.Phase) * HATCH_VFX.SwayAmplitude;
				placePet(pet, current, sway, bob, 1);
				placeLabel(pet, current, true);
			}
		});
		if (!ok) return;

		// -- Exit: pets shrink and drop toward the inventory ---------------------
		runPhase(timing.Exit, frameHook, (t, _elapsed, current) => {
			const eased = easeInCubic(t);
			for (const pet of pets) {
				placePet(pet, current, 0, -HATCH_VFX.ExitDrop * eased, 1 - eased);
				placeLabel(pet, current, t < HATCH_VFX.LabelDelay);
			}
		});
	} finally {
		const current = Workspace.CurrentCamera;
		if (current) current.FieldOfView = baseFov;
		for (const entry of eggs) entry.Model.Destroy();
		for (const pet of pets) pet.Model.Destroy();
		for (const holder of bursts) holder.Destroy();
		for (const shard of shards) shard.Part.Destroy();
		for (const entry of rig) entry.Holder.Destroy();
		ui.Destroy();
		for (const entry of hiddenGuis) {
			if (entry.Gui.Parent) entry.Gui.Enabled = entry.Enabled;
		}
	}
}
