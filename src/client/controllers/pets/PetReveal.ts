import { Players, RunService, Workspace } from "@rbxts/services";
import { mount } from "@rbxts/vide";
import { EGG_WORLD_LAYOUT, EggDefinition, PetDefinition, PetRarity, getPet, rarityRank } from "shared/config/Pets";
import type { PetRecord } from "shared/data/PetStacks";
import {
	HATCH_EMPHASIS, HATCH_LAYOUT, HATCH_TEXT, HATCH_TIMING, HATCH_VFX, hatchEffectRarity,
} from "shared/config/Hatching";
import { addEggDecor } from "shared/utils/EggBuilder";
import { AutoOpenSwitch } from "client/ui/components/AutoOpenSwitch";
import { Theme } from "client/ui/theme/Theme";
import { SoundController } from "client/controllers/SoundController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import type { KeepRarity, PlayerSettings } from "shared/config/Settings";
import {
	REVEAL_HIGHLIGHT_LIMIT, addHighlight, applyLook, clearLook, createPetModel, fitToSize, preparePet, setPetFacing,
} from "./PetVisuals";

export interface RevealOptions {
	/** Shorter animation, used while auto-hatching. */
	Fast: boolean;
	AutoOpen: () => boolean;
	ToggleAuto: () => void;
	/** True the first time the player sees this pet type (called once per record, in order). */
	IsNew: (record: PetRecord) => boolean;
	IsCancelled?: () => boolean;
}

interface Egg {
	Model: Model;
	Cell: Vector3;
	LastScale: number;
}
interface HatchedPet {
	Model: Model;
	BaseScale: number;
	LastScale: number;
	CenterOffset: Vector3;
	BoundsHeight: number;
	Cell: Vector3;
	CellSize: number;
	Phase: number;
	Anchor?: Frame;
	AnchorScale?: UIScale;
	LabelShown: boolean;
}
interface RevealUi {
	Details: Frame;
	Destroy: () => void;
}

const WHITE = Color3.fromRGB(255, 255, 255);
const COLOR_NEW = Color3.fromRGB(255, 225, 90);
const LABEL_SIZE = new Vector2(244, 112);

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function clamp01(value: number): number {
	return math.clamp(value, 0, 1);
}

function easeOutCubic(t: number): number {
	return 1 - math.pow(1 - t, 3);
}
function easeInCubic(t: number): number {
	return t * t * t;
}
/** Runs `update` every frame for `duration` seconds. Returns false if the camera disappeared. */
function runPhase(
	duration: number,
	onFrame: (camera: Camera, deltaTime: number) => void,
	update: (t: number, elapsed: number, camera: Camera) => void,
	isCancelled: () => boolean = () => false,
): boolean {
	const start = os.clock();
	let previous = start;
	while (true) {
		if (isCancelled()) return false;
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

	const unmount = mount(
		() => AutoOpenSwitch({ enabled: options.AutoOpen, onToggle: options.ToggleAuto }),
		gui,
	);

	gui.Parent = playerGui;
	return {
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
	let namePrefix = "";
	if (record.Shiny === true) namePrefix = "Shiny";
	if (variant !== "Normal") namePrefix = namePrefix.size() > 0 ? `${namePrefix} ${variantPrefix}` : variantPrefix;
	const settings = PlayerDataStore.get<PlayerSettings>(["Settings"])();
	const keepRarity = settings?.KeepRarity ?? "All";
	const deleted = keepRarity !== "All" && rarityRank(definition.Rarity) < rarityRank(keepRarity as PetRarity);
	const nameY = isNew ? 18 : 0;
	const petName = addText(anchor, "PetName", namePrefix.size() > 0 ? `${namePrefix} ${definition.Name}` : definition.Name, WHITE, nameY, 38, 22, Theme.fonts.display);
	petName.Size = new UDim2(1, 0, 0, 38);
	petName.TextWrapped = true;

	const detailY = nameY + 38;
	const rarityText = string.sub(definition.Rarity, 1, 1).upper() + string.sub(definition.Rarity, 2).lower();
	const typeLabel = addText(anchor, "PetType", rarityText, WHITE, detailY, 17, 14, Theme.fonts.bold);
	if (deleted) {
		const deletedLabel = addText(anchor, "DeletedLabel", "Deleted", Color3.fromRGB(255, 65, 75), detailY + 17, 18, 15, Theme.fonts.display);
		deletedLabel.TextStrokeTransparency = 0.1;
	}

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
	rarityGradient.Color = Theme.rarity[definition.Rarity];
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
function getHatchFolder(): Folder {
	const existing = Workspace.FindFirstChild("LocalHatch");
	let folder: Folder;
	if (existing?.IsA("Folder")) {
		folder = existing;
	} else {
		existing?.Destroy();
		folder = new Instance("Folder");
		folder.Name = "LocalHatch";
		folder.Parent = Workspace;
	}
	for (const child of folder.GetChildren()) child.Destroy();
	return folder;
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
	const aspect = camera.ViewportSize.X / math.max(camera.ViewportSize.Y, 1);
	const depth = HATCH_LAYOUT.Depth;
	const baseFov = camera.FieldOfView;
	const visibleHeight = 2 * depth * math.tan(math.rad(baseFov) / 2);
	const visibleWidth = visibleHeight * aspect;
	const safeWidth = visibleWidth * 0.92;
	const safeHeight = visibleHeight * 0.92;
	const makeGrid = (count: number) => {
		const columns = count <= 3 ? count : math.max(1, math.ceil(math.sqrt(count * aspect)));
		const rows = math.ceil(count / columns);
		const cellSize = math.min(safeWidth / columns, safeHeight / rows);
		const gap = cellSize * 0.08;
		const modelSize = cellSize * (count <= 3 ? 0.64 : 0.84);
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
	const hatchModels = getHatchFolder();
	const hiddenParts = new Map<BasePart, number>();
	let lastOcclusionCheck = 0;
	const raycastParams = new RaycastParams();
	raycastParams.FilterType = Enum.RaycastFilterType.Exclude;
	const baseExcluded: Instance[] = [hatchModels];
	const character = Players.LocalPlayer.Character;
	if (character) baseExcluded.push(character);
	const frameHook = (_current: Camera) => {};
	const hideOccluders = (target: Vector3) => {
		const now = os.clock();
		if (now - lastOcclusionCheck < 0.075) return;
		lastOcclusionCheck = now;
		const origin = Workspace.CurrentCamera?.CFrame.Position;
		if (!origin) return;
		const direction = target.sub(origin);
		if (direction.Magnitude <= 0.1) return;
		const excluded = [...baseExcluded];
		for (let hitIndex = 0; hitIndex < 2; hitIndex++) {
			raycastParams.FilterDescendantsInstances = excluded;
			const result = Workspace.Raycast(origin, direction, raycastParams);
			if (!result) break;
			const hit = result.Instance;
			if (hit.IsA("BasePart") && !hiddenParts.has(hit)) {
				hiddenParts.set(hit, hit.LocalTransparencyModifier);
				hit.LocalTransparencyModifier = 1;
			}
			excluded.push(hit);
		}
	};

	const placeEgg = (entry: Egg, current: Camera, offset: Vector3, scale: number, roll: number, pitch: number) => {
		const world = current.CFrame.PointToWorldSpace(entry.Cell.add(offset));
		hideOccluders(world);
		const targetScale = math.max(0.02, eggScale * scale);
		if (math.abs(entry.LastScale - targetScale) > 0.0001) {
			entry.Model.ScaleTo(targetScale);
			entry.LastScale = targetScale;
		}
		entry.Model.PivotTo(CFrame.lookAt(world, current.CFrame.Position).mul(CFrame.Angles(pitch, 0, roll)));
	};

	const placePet = (pet: HatchedPet, current: Camera, yaw: number, bob: number, scale: number) => {
		const world = current.CFrame.PointToWorldSpace(pet.Cell.add(new Vector3(0, bob, 0)));
		hideOccluders(world);
		const targetScale = math.max(0.02, pet.BaseScale * scale);
		if (math.abs(pet.LastScale - targetScale) > 0.0001) {
			pet.Model.ScaleTo(targetScale);
			pet.LastScale = targetScale;
		}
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
		const pivot = pet.Model.GetPivot();
		const scaledHeight = pet.BoundsHeight * (pet.Model.GetScale() / math.max(pet.BaseScale, 0.001));
		const bottom = pivot.PointToWorldSpace(pet.CenterOffset).sub(current.CFrame.UpVector.mul(scaledHeight * 0.5));
		const [point, onScreen] = current.WorldToViewportPoint(bottom);
		const petDepth = math.max(0.1, -pet.Cell.Z);
		const cellWidth = current.ViewportSize.X * pet.CellSize / (2 * petDepth * math.tan(math.rad(current.FieldOfView) / 2) * aspect);
		pet.Anchor.Size = UDim2.fromOffset(math.max(64, math.min(LABEL_SIZE.X, cellWidth * 0.96)), pet.Anchor.Size.Y.Offset);
		pet.Anchor.Visible = visible && onScreen && point.Z > 0;
		pet.Anchor.Position = UDim2.fromOffset(point.X, point.Y + 4);
	};

	try {
		// Eggs appear immediately; only their rotation is animated below.
		const detailed = total <= HATCH_LAYOUT.MaxDetailedEggs;
		for (let i = 0; i < total; i++) {
			const model = buildEggModel(egg, detailed);
			model.ScaleTo(eggScale);
			model.Parent = hatchModels;
			const entry = { Model: model, Cell: cellOf(i), LastScale: eggScale };
			eggs.push(entry);
			placeEgg(entry, camera, Vector3.zero, 1, 0, 0);
		}

		// -- Egg wobble: six increasingly fast side-to-side swings -----------------
		SoundController.play("EGG_WOBBLE", { volume: options.Fast ? 0.82 : 1, playbackSpeed: options.Fast ? 1.12 : 1 });
		const wobbleDuration = options.Fast ? 0.72 : 1.2;
		let ok = runPhase(wobbleDuration, frameHook, (t, elapsed, current) => {
			const frequency = 12 + 23 * t;
			const amplitude = math.rad(8 + 16 * t);
			const roll = math.sin(elapsed * frequency) * amplitude;
			for (const entry of eggs) placeEgg(entry, current, Vector3.zero, 1, roll, 0);
		}, options.IsCancelled);
		if (!ok) return;

		SoundController.play("EGG_CRACK");
		for (const entry of eggs) entry.Model.Destroy();
		eggs.clear();

		for (let i = 0; i < total; i++) {
			const record = records[i];
			const definition = getPet(record.PetId);
			const model = createPetModel(record.PetId, record.Variant);
			preparePet(model);
			fitToSize(model, petTargetSize);
			applyLook(model, { Variant: record.Variant ?? "Normal", Shiny: record.Shiny === true });
			addHighlight(model, true, REVEAL_HIGHLIGHT_LIMIT);

			const [bounds, boundsSize] = model.GetBoundingBox();
			const centerOffset = model.GetPivot().PointToObjectSpace(bounds.Position);
			const label = definition ? createLabel(ui.Details, record, definition, options.IsNew(record), batchLabelSizeFactor) : undefined;
			const pet: HatchedPet = {
				Model: model,
				BaseScale: model.GetScale(),
				LastScale: model.GetScale(),
				CenterOffset: centerOffset,
				BoundsHeight: boundsSize.Y,
				Cell: cellOf(i),
				CellSize: grid.cellSize,
				Phase: i * 1.3,
				LabelShown: false,
				Anchor: label?.Anchor,
				AnchorScale: label?.Scale,
			};
			model.Parent = hatchModels;
			pets.push(pet);
			placePet(pet, camera, 0, 0, 1);
			placeLabel(pet, camera, false);
		}

		SoundController.play(
			rarityRank(batchRarity) >= rarityRank("Epic") ? "RARE_PET_REVEAL" : "PET_REVEAL",
			{ volume: options.Fast ? 0.82 : 1 },
		);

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
			ok = runPhase(options.Fast ? timing.IndividualHold : math.max(timing.IndividualHold, 0.62), frameHook, (_t, _elapsed, current) => {
				for (const pet of pets) {
					placePet(pet, current, 0, 0, 1);
					if (pet.AnchorScale) pet.AnchorScale.Scale = 0;
					placeLabel(pet, current, false);
				}
			}, options.IsCancelled);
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
			for (const member of groups[i].Members) cells.push(member.Cell);
			groupStartCells.push(cells);
		}

		// Stage two: identical pets converge into their grouped positions.
		ok = runPhase(options.Fast ? timing.Combine * 0.8 : timing.Combine, frameHook, (t, _elapsed, current) => {
			const eased = easeOutCubic(t);
			for (let i = 0; i < groups.size(); i++) {
				const group = groups[i];
				const target = groupCellOf(i);
				for (let j = 0; j < group.Members.size(); j++) {
					const pet = group.Members[j];
					pet.Cell = groupStartCells[i][j].Lerp(target, eased);
					const scale = j === 0 ? 1 + (groupScaleFactor - 1) * eased : 1 - eased;
					placePet(pet, current, 0, 0, scale);
					if (pet.AnchorScale) pet.AnchorScale.Scale = j === 0 ? eased : 1 - eased;
					placeLabel(pet, current, j === 0);
				}
			}
		}, options.IsCancelled);
		if (!ok) return;

		const groupedPets: HatchedPet[] = [];
		for (let i = 0; i < groups.size(); i++) {
			const group = groups[i];
			const representative = group.Members[0];
			representative.Cell = groupCellOf(i);
			representative.CellSize = groupGrid.cellSize;
			representative.BaseScale *= groupScaleFactor;
			placePet(representative, camera, 0, 0, 1);
			if (representative.AnchorScale) representative.AnchorScale.Scale = 1;
			placeLabel(representative, camera, true);
			for (let j = 1; j < group.Members.size(); j++) {
				const duplicate = group.Members[j];
				duplicate.Anchor?.Destroy();
				clearLook(duplicate.Model);
				duplicate.Model.Destroy();
			}
			const countBadge = representative.Anchor?.FindFirstChild("CountBadge");
			if (countBadge && countBadge.IsA("TextLabel")) {
				countBadge.Visible = group.Members.size() > 1;
				if (group.Members.size() > 1) countBadge.Text = `x${group.Members.size()}`;
			}
			groupedPets.push(representative);
			representative.LabelShown = representative.Anchor !== undefined;
		}
		pets.clear();
		for (const pet of groupedPets) pets.push(pet);

		// -- Final hold: grouped results hover with their names and counts ---------
		ok = runPhase(timing.Hold + batch.HoldBonus, frameHook, (_t, _elapsed, current) => {
			for (const pet of pets) {
				placePet(pet, current, 0, 0, 1);
				placeLabel(pet, current, true);
			}
		}, options.IsCancelled);
		if (!ok) return;

		// -- Exit: lift slightly, then follow an arc down to the bottom ----------
		const exitStartCells: Vector3[] = [];
		for (const pet of pets) exitStartCells.push(pet.Cell);
		runPhase(timing.Exit, frameHook, (t, _elapsed, current) => {
			const eased = easeInCubic(t);
			for (let i = 0; i < pets.size(); i++) {
				const pet = pets[i];
				const start = exitStartCells[i];
				const endPosition = new Vector3(start.X * 0.28, -visibleHeight * 0.48, start.Z);
				const control = new Vector3(
					(start.X + endPosition.X) * 0.5,
					math.max(start.Y, endPosition.Y) + visibleHeight * 0.18,
					start.Z,
				);
				const inverse = 1 - eased;
				pet.Cell = start.mul(inverse * inverse)
					.add(control.mul(2 * inverse * eased))
					.add(endPosition.mul(eased * eased));
				placePet(pet, current, -0.18 * eased, 0, 1 - eased * 0.82);
				if (pet.AnchorScale) pet.AnchorScale.Scale = 1 - easeOutCubic(t);
				placeLabel(pet, current, t < HATCH_VFX.LabelDelay);
			}
		}, options.IsCancelled);
	} finally {
		for (const entry of eggs) entry.Model.Destroy();
		for (const pet of pets) {
			clearLook(pet.Model);
			pet.Model.Destroy();
		}
		for (const [part, transparency] of hiddenParts) {
			if (part.Parent) part.LocalTransparencyModifier = transparency;
		}
		for (const child of hatchModels.GetChildren()) child.Destroy();
		ui.Destroy();
		for (const entry of hiddenGuis) {
			if (entry.Gui.Parent) entry.Gui.Enabled = entry.Enabled;
		}
	}
}
