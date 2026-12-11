import { Players, RunService, SoundService, Workspace } from "@rbxts/services";
import { mount } from "@rbxts/vide";
import { PetDefinition, PetRarity, getPet, rarityRank } from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import {
	HATCH_EMPHASIS, HATCH_LAYOUT, HATCH_SOUNDS, HATCH_SOUND_VOLUME, HATCH_TEXT, HATCH_TIMING, HATCH_VFX,
	HatchEmphasis, HatchSoundName, hatchColumns, hatchEffectRarity, hatchEggStuds,
} from "shared/config/Hatching";
import { SimButton } from "client/ui/components/SimButton";
import { Theme } from "client/ui/theme/Theme";
import {
	REVEAL_HIGHLIGHT_LIMIT, addHighlight, createPetModel, fitToSize, getExtents, getPrimary, preparePet, setPetFacing, variantColor,
} from "./PetVisuals";

export interface RevealOptions {
	/** Shorter animation, used while auto-hatching. */
	Fast: boolean;
	/** Polled every frame; returning true ends the animation immediately. */
	ShouldSkip: () => boolean;
	StopAuto: () => void;
	/** True the first time the player sees this pet type (called once per record, in order). */
	IsNew: (record: PetRecord) => boolean;
}

interface Egg {
	Part: BasePart;
	Cell: Vector3;
	Cracks: Frame[];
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
interface HiddenGui {
	Gui: ScreenGui | BillboardGui;
	Enabled: boolean;
}
interface RevealUi {
	Gui: ScreenGui;
	Dim: Frame;
	Flash: Frame;
	Details: Frame;
	Destroy: () => void;
}

const WHITE = Color3.fromRGB(255, 255, 255);
const COLOR_NEW = Color3.fromRGB(255, 225, 90);
const COLOR_HINT = Color3.fromRGB(235, 240, 255);
const LIGHT_BRIGHTNESS = 2;
const LIGHT_RANGE = 34;
const CRACK_SEGMENTS_PER_STAGE = 2;
const FIRST_CRACK_ANGLE = 0.4;
const LABEL_SIZE = new Vector2(240, 84);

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

/** Runs `update` every frame for `duration` seconds. Returns false if the player skipped. */
function runPhase(
	duration: number,
	wantsSkip: () => boolean,
	onFrame: (camera: Camera) => void,
	update: (t: number, elapsed: number, camera: Camera) => void,
): boolean {
	const start = os.clock();
	while (true) {
		if (wantsSkip()) return false;
		const camera = Workspace.CurrentCamera;
		if (!camera) return false;
		const elapsed = os.clock() - start;
		const t = duration > 0 ? clamp01(elapsed / duration) : 1;
		onFrame(camera);
		update(t, elapsed, camera);
		if (t >= 1) return true;
		RunService.PreRender.Wait();
	}
}

function hideOtherUi(playerGui: PlayerGui): HiddenGui[] {
	const hidden: HiddenGui[] = [];
	for (const child of playerGui.GetChildren()) {
		if (child.IsA("ScreenGui") || child.IsA("BillboardGui")) {
			hidden.push({ Gui: child, Enabled: child.Enabled });
			child.Enabled = false;
		}
	}
	return hidden;
}

function restoreOtherUi(hidden: HiddenGui[]) {
	for (const entry of hidden) if (entry.Gui.Parent) entry.Gui.Enabled = entry.Enabled;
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
	label.TextStrokeTransparency = 1;
	label.ZIndex = 6;
	const stroke = new Instance("UIStroke");
	stroke.Color = Theme.colors.textOutline;
	stroke.Thickness = Theme.sizes.textStroke;
	stroke.LineJoinMode = Enum.LineJoinMode.Bevel;
	stroke.Parent = label;
	label.Parent = parent;
	return label;
}

function createRevealUi(options: RevealOptions, onSkip: () => void): RevealUi {
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	const gui = new Instance("ScreenGui");
	gui.Name = "PetHatchReveal";
	gui.ResetOnSpawn = false;
	gui.IgnoreGuiInset = true;
	gui.DisplayOrder = 1000;
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;

	const dim = fullFrame("Dim", Color3.fromRGB(0, 0, 0), 1);
	dim.Parent = gui;

	const catcher = new Instance("TextButton");
	catcher.Name = "SkipCatcher";
	catcher.Size = UDim2.fromScale(1, 1);
	catcher.BackgroundTransparency = 1;
	catcher.Text = "";
	catcher.AutoButtonColor = false;
	catcher.ZIndex = 2;
	catcher.Activated.Connect(() => onSkip());
	catcher.Parent = gui;

	const details = fullFrame("Details", WHITE, 5);
	details.Parent = gui;

	const flash = fullFrame("Flash", WHITE, 20);
	flash.Parent = gui;

	const hint = new Instance("TextLabel");
	hint.Name = "SkipHint";
	hint.AnchorPoint = new Vector2(0.5, 1);
	hint.Position = new UDim2(0.5, 0, 1, -18);
	hint.Size = UDim2.fromOffset(420, 28);
	hint.BackgroundTransparency = 1;
	hint.Text = HATCH_TEXT.SkipHint;
	hint.TextSize = 18;
	hint.FontFace = Theme.fonts.bold;
	hint.TextColor3 = COLOR_HINT;
	hint.TextTransparency = 0.25;
	hint.ZIndex = 6;
	const hintStroke = new Instance("UIStroke");
	hintStroke.Color = Theme.colors.textOutline;
	hintStroke.Thickness = 2;
	hintStroke.Parent = hint;
	hint.Parent = gui;

	let unmount: (() => void) | undefined;
	if (options.Fast) {
		unmount = mount(
			() =>
				SimButton({
					name: "StopAuto",
					text: HATCH_TEXT.StopAuto,
					size: UDim2.fromOffset(160, 42),
					position: new UDim2(0.5, 0, 1, -54),
					anchorPoint: new Vector2(0.5, 1),
					textSize: 20,
					gradient: Theme.gradients.red,
					color: WHITE,
					strokeColor: Theme.colors.outline,
					zIndex: 30,
					onClick: () => options.StopAuto(),
				}),
			gui,
		);
	}

	gui.Parent = playerGui;
	return {
		Gui: gui,
		Dim: dim,
		Flash: flash,
		Details: details,
		Destroy: () => {
			if (unmount) unmount();
			gui.Destroy();
		},
	};
}

function createLabel(details: Frame, record: PetRecord, definition: PetDefinition, isNew: boolean): { Anchor: Frame; Scale: UIScale } {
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
	addText(anchor, "PetName", definition.Name, WHITE, 22, 32, 28, Theme.fonts.display);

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
// World objects
// ---------------------------------------------------------------------------
function createLights(camera: Camera): BasePart[] {
	const lights: BasePart[] = [];
	for (const side of [-1, 1]) {
		const holder = new Instance("Part");
		holder.Name = "PetHatchLight";
		holder.Size = new Vector3(0.2, 0.2, 0.2);
		holder.Transparency = 1;
		holder.Anchored = true;
		holder.CanCollide = false;
		holder.CanTouch = false;
		holder.CanQuery = false;
		holder.CastShadow = false;
		holder.SetAttribute("OffsetX", side * 9);
		const light = new Instance("PointLight");
		light.Brightness = LIGHT_BRIGHTNESS;
		light.Range = LIGHT_RANGE;
		light.Color = WHITE;
		light.Parent = holder;
		holder.Parent = camera;
		lights.push(holder);
	}
	return lights;
}

function updateLights(lights: BasePart[], camera: Camera) {
	for (const holder of lights) {
		const offsetX = holder.GetAttribute("OffsetX");
		holder.CFrame = camera.CFrame.mul(new CFrame(typeIs(offsetX, "number") ? offsetX : 0, 5, -4));
	}
}

function addCracks(egg: BasePart): Frame[] {
	const surface = new Instance("SurfaceGui");
	surface.Name = "EggCracks";
	surface.Face = Enum.NormalId.Front;
	surface.SizingMode = Enum.SurfaceGuiSizingMode.FixedSize;
	surface.CanvasSize = new Vector2(256, 256);
	surface.AlwaysOnTop = true;
	surface.LightInfluence = 0;
	surface.Parent = egg;

	const lines: Frame[] = [];
	for (let stage = 0; stage < HATCH_VFX.CrackStages; stage++) {
		const angle = (stage * 2 * math.pi) / HATCH_VFX.CrackStages + FIRST_CRACK_ANGLE;
		for (let segment = 0; segment < CRACK_SEGMENTS_PER_STAGE; segment++) {
			const line = new Instance("Frame");
			line.Name = "Crack" + stage + "_" + segment;
			line.AnchorPoint = new Vector2(0.5, 0.5);
			line.Size = UDim2.fromOffset(150 - segment * 40, 7 - segment * 2);
			line.Position = UDim2.fromOffset(128 + math.cos(angle) * 34, 128 + math.sin(angle) * 34);
			line.Rotation = math.deg(angle) + segment * 38;
			line.BackgroundColor3 = Theme.colors.outline;
			line.BorderSizePixel = 0;
			line.Visible = false;
			line.Parent = surface;
			lines.push(line);
		}
	}
	return lines;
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
	emitter.LightEmission = 0.7;
	emitter.Acceleration = new Vector3(0, -30, 0);
	emitter.Drag = 2;
	emitter.Rotation = new NumberRange(0, 360);
	emitter.RotSpeed = new NumberRange(-240, 240);
	emitter.Parent = holder;
	emitter.Emit(count);
	return holder;
}

function addSparkles(pet: Model, color: Color3, rate: number) {
	const primary = getPrimary(pet);
	if (!primary) return;
	const emitter = new Instance("ParticleEmitter");
	emitter.Name = "HatchSparkles";
	emitter.Rate = rate;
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
/** Plays the egg opening for `records` in front of the camera. Yields until finished or skipped. */
export function revealPets(eggTemplate: BasePart, records: PetRecord[], options: RevealOptions) {
	const camera = Workspace.CurrentCamera;
	if (!camera || records.size() === 0) return;

	const total = records.size();
	const timing = options.Fast ? HATCH_TIMING.Fast : HATCH_TIMING.Normal;
	const stagger = total > 1 ? math.min(timing.Stagger, HATCH_LAYOUT.MaxStaggerSeconds / (total - 1)) : 0;
	let skipped = false;
	const wantsSkip = () => skipped || options.ShouldSkip();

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

	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	const hidden = hideOtherUi(playerGui);
	const ui = createRevealUi(options, () => {
		skipped = true;
	});
	const lights = createLights(camera);
	const eggs: Egg[] = [];
	const pets: HatchedPet[] = [];
	const bursts: BasePart[] = [];
	const frameHook = (current: Camera) => updateLights(lights, current);

	const templateLargest = math.max(eggTemplate.Size.X, eggTemplate.Size.Y, eggTemplate.Size.Z, 0.01);
	const eggBaseSize = eggTemplate.Size.mul(eggStuds / templateLargest);

	const placeEgg = (egg: Egg, current: Camera, offset: Vector3, scale: number, roll: number, pitch: number, squash: number) => {
		const world = current.CFrame.PointToWorldSpace(egg.Cell.add(offset));
		egg.Part.CFrame = CFrame.lookAt(world, current.CFrame.Position).mul(CFrame.Angles(pitch, 0, roll));
		egg.Part.Size = new Vector3(
			eggBaseSize.X * scale * (1 + squash),
			eggBaseSize.Y * scale * (1 - squash),
			eggBaseSize.Z * scale * (1 + squash),
		);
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
		for (let i = 0; i < total; i++) {
			const part = eggTemplate.Clone();
			part.Name = "LocalEggOpening";
			part.Anchored = true;
			part.CanCollide = false;
			part.CanTouch = false;
			part.CanQuery = false;
			part.CastShadow = false;
			part.Size = eggBaseSize.mul(0.05);
			part.Parent = camera;
			const light = new Instance("PointLight");
			light.Brightness = 0;
			light.Range = 14;
			light.Color = WHITE;
			light.Parent = part;
			eggs.push({
				Part: part,
				Cell: cellOf(i),
				Cracks: addCracks(part),
				ShownStages: 0,
				Light: light,
				BaseColor: part.Color,
				Phase: i * 2.399,
			});
		}

		let ok = runPhase(timing.Entrance + stagger * (total - 1), wantsSkip, frameHook, (_t, elapsed, current) => {
			ui.Dim.BackgroundTransparency = 1 - HATCH_VFX.DimOpacity * clamp01(elapsed / timing.Entrance);
			for (let i = 0; i < eggs.size(); i++) {
				const localProgress = clamp01((elapsed - i * stagger) / timing.Entrance);
				const rise = HATCH_LAYOUT.EggRise * (1 - easeOutCubic(localProgress));
				placeEgg(eggs[i], current, new Vector3(0, rise, 0), math.max(0.05, easeOutBack(localProgress, 0.1)), 0, 0, 0);
			}
		});
		if (!ok) return;

		// -- Shake: faster and harder, cracks appear, eggs glow ------------------
		playSound("Shake");
		let crackSoundStage = 0;
		ok = runPhase(timing.Shake, wantsSkip, frameHook, (t, elapsed, current) => {
			const amplitude = HATCH_VFX.ShakeMinAngle + (HATCH_VFX.ShakeMaxAngle - HATCH_VFX.ShakeMinAngle) * math.pow(t, 1.8);
			const frequency = HATCH_VFX.ShakeMinFrequency + (HATCH_VFX.ShakeMaxFrequency - HATCH_VFX.ShakeMinFrequency) * t;
			const stage = math.min(math.floor(t * (HATCH_VFX.CrackStages + 1)), HATCH_VFX.CrackStages);
			current.FieldOfView = baseFov - HATCH_VFX.ShakePull * t;

			for (const egg of eggs) {
				const roll = amplitude * math.sin(elapsed * frequency + egg.Phase);
				const pitch = amplitude * 0.25 * math.sin(elapsed * frequency * 0.7 + egg.Phase);
				let squash = 0;
				for (let s = 1; s <= HATCH_VFX.CrackStages; s++) {
					const distance = math.abs(t - s / (HATCH_VFX.CrackStages + 1));
					if (distance < HATCH_VFX.SquashWindow) squash = math.max(squash, (1 - distance / HATCH_VFX.SquashWindow) * HATCH_VFX.SquashPulse);
				}
				placeEgg(egg, current, Vector3.zero, 1, roll, pitch, squash);

				while (egg.ShownStages < stage) {
					for (let segment = 0; segment < CRACK_SEGMENTS_PER_STAGE; segment++) {
						const line = egg.Cracks[egg.ShownStages * CRACK_SEGMENTS_PER_STAGE + segment];
						if (line) line.Visible = true;
					}
					egg.ShownStages++;
				}
				egg.Part.Color = egg.BaseColor.Lerp(WHITE, t * t * 0.6);
				egg.Light.Brightness = t * t * 2.5;
			}
			if (stage > crackSoundStage) {
				crackSoundStage = stage;
				playSound("Crack");
			}
		});
		if (!ok) return;

		// -- Burst: eggs explode, pets pop out ----------------------------------
		const burstCamera = Workspace.CurrentCamera;
		if (!burstCamera) return;
		playSound("Burst");
		playSound("Reveal");
		if (rarityRank(batchRarity) >= rarityRank("Epic")) playSound("Rare");

		const perEgg = math.clamp(math.floor(HATCH_VFX.BurstParticleBudget / total), 2, HATCH_VFX.BurstParticlesPerEgg);
		for (const egg of eggs) {
			bursts.push(emitBurst(burstCamera, egg.Part.Position, egg.BaseColor, perEgg));
			egg.Part.Destroy();
		}
		eggs.clear();

		const labeled = total <= HATCH_LAYOUT.MaxLabeledPets;
		for (let i = 0; i < total; i++) {
			const record = records[i];
			const definition = getPet(record.PetId);
			const model = createPetModel(record.PetId, record.Variant);
			preparePet(model);
			fitToSize(model, eggStuds * HATCH_LAYOUT.PetToEggRatio);
			const effectRarity = definition ? hatchEffectRarity(definition.Rarity, record.Variant, record.Shiny) : "Common";
			const effect = HATCH_EMPHASIS[effectRarity];
			const accent = record.Variant !== "Normal" ? variantColor(record.Variant)
				: definition ? Theme.rarity[definition.Rarity] : variantColor("Normal");
			addHighlight(model, accent, 0.72, true, REVEAL_HIGHLIGHT_LIMIT);
			if (effect.Sparkles > 0) addSparkles(model, accent, effect.Sparkles);

			const pet: HatchedPet = {
				Model: model,
				BaseScale: model.GetScale(),
				Effect: effect,
				Cell: cellOf(i),
				Phase: i * 1.3,
				LabelShown: false,
			};
			if (labeled && definition) {
				const label = createLabel(ui.Details, record, definition, options.IsNew(record));
				pet.Anchor = label.Anchor;
				pet.AnchorScale = label.Scale;
			}
			model.ScaleTo(math.max(0.02, pet.BaseScale * 0.02));
			model.Parent = burstCamera;
			pets.push(pet);
		}

		ok = runPhase(timing.Pop + stagger * (total - 1), wantsSkip, frameHook, (_t, elapsed, current) => {
			const flashT = clamp01(elapsed / HATCH_VFX.FlashSeconds);
			ui.Flash.BackgroundTransparency = 1 - HATCH_VFX.FlashOpacity * batch.Flash * math.pow(1 - flashT, 2);
			current.FieldOfView = baseFov - batch.FovPunch * (1 - easeOutCubic(clamp01(elapsed / HATCH_VFX.FovRecoverSeconds)));
			for (let i = 0; i < pets.size(); i++) {
				const pet = pets[i];
				const localProgress = clamp01((elapsed - i * stagger) / timing.Pop);
				placePet(pet, current, (1 - easeOutCubic(localProgress)) * 2 * math.pi, 0, easeOutBack(localProgress, pet.Effect.PopOvershoot));
				if (pet.AnchorScale) {
					const labelT = clamp01((localProgress - HATCH_VFX.LabelDelay) / (1 - HATCH_VFX.LabelDelay));
					pet.AnchorScale.Scale = easeOutBack(labelT, 0.1);
					pet.LabelShown = labelT > 0;
				}
				placeLabel(pet, current, pet.LabelShown);
			}
		});
		if (!ok) return;
		burstCamera.FieldOfView = baseFov;

		// -- Hold: pets hover and sway ---------------------------------------------
		ok = runPhase(timing.Hold + batch.HoldBonus, wantsSkip, frameHook, (_t, elapsed, current) => {
			ui.Flash.BackgroundTransparency = 1;
			for (const pet of pets) {
				const bob = math.sin(elapsed * 2.2 + pet.Phase) * HATCH_VFX.HoverAmplitude;
				const sway = math.sin(elapsed * 1.3 + pet.Phase) * HATCH_VFX.SwayAmplitude;
				placePet(pet, current, sway, bob, 1);
				placeLabel(pet, current, true);
			}
		});
		if (!ok) return;

		// -- Exit: pets shrink and drop toward the inventory ---------------------
		runPhase(timing.Exit, wantsSkip, frameHook, (t, _elapsed, current) => {
			const eased = easeInCubic(t);
			ui.Dim.BackgroundTransparency = 1 - HATCH_VFX.DimOpacity * (1 - t);
			for (const pet of pets) {
				placePet(pet, current, 0, -HATCH_VFX.ExitDrop * eased, 1 - eased);
				placeLabel(pet, current, t < HATCH_VFX.LabelDelay);
			}
		});
	} finally {
		const current = Workspace.CurrentCamera;
		if (current) current.FieldOfView = baseFov;
		for (const egg of eggs) egg.Part.Destroy();
		for (const pet of pets) pet.Model.Destroy();
		for (const holder of bursts) holder.Destroy();
		for (const holder of lights) holder.Destroy();
		ui.Destroy();
		restoreOtherUi(hidden);
	}
}
