import { Players, RunService, Workspace } from "@rbxts/services";
import { create, mount, source } from "@rbxts/vide";
import { getPet } from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import { Theme } from "client/ui/theme/Theme";
import { SimButton } from "client/ui/components/SimButton";
import {
	REVEAL_HIGHLIGHT_LIMIT, addHighlight, createPetModel, fitToSize, getExtents, getPivot, preparePet, setPetFacing, variantColor,
} from "./PetVisuals";

const DEFAULT_COLUMNS = 4;
const PET_SIZE = 2.2;
const GRID_SPACING = 3;
const LARGE_GRID_SPACING = 3.6;

function createRevealLights(camera: Camera): BasePart[] {
	const lights: BasePart[] = [];
	for (const x of [-7, 7]) {
		const holder = new Instance("Part");
		holder.Name = "PetRevealLight";
		holder.Size = new Vector3(0.2, 0.2, 0.2);
		holder.Transparency = 1;
		holder.Anchored = true;
		holder.CanCollide = false;
		holder.CanTouch = false;
		holder.CanQuery = false;
		holder.CastShadow = false;
		const light = new Instance("PointLight");
		light.Name = "PetRevealFill";
		light.Color = Color3.fromRGB(235, 242, 255);
		light.Brightness = 0.85;
		light.Range = 30;
		light.Shadows = false;
		light.Parent = holder;
		holder.CFrame = camera.CFrame.mul(new CFrame(x, 0, -7));
		holder.Parent = camera;
		lights.push(holder);
	}
	return lights;
}

function updateRevealLights(lights: BasePart[], camera: Camera) {
	for (let i = 0; i < lights.size(); i++) {
		lights[i].CFrame = camera.CFrame.mul(new CFrame(i === 0 ? -7 : 7, 0, -7));
	}
}

export interface RevealOptions {
	/** Shorter animation, used by auto-hatch. */
	Fast: boolean;
	/** Number of player taps received during the egg cracking sequence. */
	GetTapCount: () => number;
	/** Polled every frame; returning true ends the animation immediately. */
	ShouldSkip: () => boolean;
	/** Stops auto-hatch without skipping the current reveal. */
	StopAuto: () => void;
}

function gridPosition(index: number, total: number, camera: Camera, lift = 0): Vector3 {
	if (total <= 8) {
		const row = math.floor(index / DEFAULT_COLUMNS);
		const inRow = math.min(DEFAULT_COLUMNS, total - row * DEFAULT_COLUMNS);
		const column = index % DEFAULT_COLUMNS;
		const rows = math.ceil(total / DEFAULT_COLUMNS);
		const x = (column - (inRow - 1) / 2) * GRID_SPACING;
		const y = ((rows - 1) / 2 - row) * GRID_SPACING + lift;
		return new Vector3(x, y, -9);
	}

	const aspect = camera.ViewportSize.X / math.max(camera.ViewportSize.Y, 1);
	const columns = math.min(total, math.ceil(math.sqrt(total * aspect)));
	const rows = math.ceil(total / columns);
	const spacing = LARGE_GRID_SPACING;
	const inRow = math.min(columns, total - math.floor(index / columns) * columns);
	const row = math.floor(index / columns);
	const column = index % columns;
	const width = (columns - 1) * spacing;
	const height = (rows - 1) * spacing;
	const halfFovTangent = math.tan(math.rad(camera.FieldOfView) / 2);
	const horizontalDistance = width / math.max(2 * halfFovTangent * aspect, 0.01);
	const verticalDistance = height / math.max(2 * halfFovTangent, 0.01);
	const depth = math.max(9, horizontalDistance, verticalDistance) * 1.12;
	const x = (column - (inRow - 1) / 2) * spacing;
	const y = ((rows - 1) / 2 - row) * spacing + lift;
	return new Vector3(x, y, -depth);
}

function petType(record: PetRecord): string | undefined {
	const variant = record.Variant ?? "Normal";
	if (record.Shiny) return variant === "Normal" ? "SHINY" : "SHINY " + string.upper(variant);
	return variant === "Normal" ? undefined : string.upper(variant);
}

function createRevealGui(options: RevealOptions): { gui: ScreenGui; setTapCount: (count: number) => void } {
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	const gui = new Instance("ScreenGui");
	gui.Name = "PetRevealUI";
	gui.ResetOnSpawn = false;
	gui.IgnoreGuiInset = true;
	gui.DisplayOrder = 1000;
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;

	const tapText = source("TAP (0/6)");
	mount(() => create("TextLabel")({
		Name: "TapProgress",
		Size: UDim2.fromOffset(260, 42),
		Position: new UDim2(0.5, 0, 1, -64),
		AnchorPoint: new Vector2(0.5, 1),
		BackgroundTransparency: 1,
		Text: tapText,
		TextColor3: Color3.fromRGB(255, 255, 255),
		TextSize: 28,
		FontFace: Theme.fonts.display,
		ZIndex: 40,
		[0]: create("UIStroke")({ Color: Color3.fromRGB(15, 15, 20), Thickness: 3, LineJoinMode: Enum.LineJoinMode.Bevel }),
	}), gui);

	if (options.Fast) {
		let stopButton: Frame | undefined;
		mount(() => {
			stopButton = SimButton({
				name: "StopAuto", text: "STOP AUTO", size: UDim2.fromOffset(140, 35),
				position: new UDim2(0.5, 0, 1, -14), anchorPoint: new Vector2(0.5, 1),
				textSize: 20, color: Color3.fromRGB(255, 255, 255), gradient: Theme.gradients.red,
				strokeColor: Theme.colors.outline, zIndex: 30,
				onClick: () => { options.StopAuto(); stopButton?.Destroy(); },
			});
			return stopButton;
		}, gui);
	}

	const details = new Instance("Frame");
	details.Name = "PetDetails";
	details.Size = UDim2.fromScale(1, 1);
	details.BackgroundTransparency = 1;
	details.Parent = gui;
	gui.Parent = playerGui;
	return { gui, setTapCount: (count: number) => tapText("TAP (" + count + "/6)") };
}
function outlinedText(parent: Instance, name: string, text: string, color: Color3, y: number): TextLabel {
	const label = new Instance("TextLabel");
	label.Name = name;
	label.Size = UDim2.fromOffset(200, 22);
	label.Position = UDim2.fromOffset(0, y);
	label.BackgroundTransparency = 1;
	label.Text = text;
	label.TextColor3 = color;
	label.TextSize = 18;
	label.TextScaled = false;
	label.FontFace = Theme.fonts.display;
	label.TextXAlignment = Enum.TextXAlignment.Center;
	label.TextTruncate = Enum.TextTruncate.AtEnd;
	label.ZIndex = 6;
	label.Parent = parent;

	const stroke = new Instance("UIStroke");
	stroke.Color = Theme.colors.textOutline;
	stroke.Thickness = 2;
	stroke.LineJoinMode = Enum.LineJoinMode.Bevel;
	stroke.Parent = label;
	return label;
}

function addPetDetails(gui: ScreenGui, records: PetRecord[]): Frame[] {
	const details = gui.FindFirstChild("PetDetails") as Frame;
	const anchors: Frame[] = [];
	for (let index = 0; index < records.size(); index++) {
		const record = records[index];
		const definition = getPet(record.PetId);
		const anchor = new Instance("Frame");
		anchor.Name = "PetText_" + record.Id;
		anchor.Size = UDim2.fromOffset(200, 66);
		anchor.AnchorPoint = new Vector2(0.5, 0);
		anchor.BackgroundTransparency = 1;
		anchor.ZIndex = 5;
		anchor.Parent = details;

		outlinedText(anchor, "PetName", string.upper(definition?.Name ?? record.PetId), Color3.fromRGB(255, 255, 255), 0);
		outlinedText(anchor, "Rarity", string.upper(definition?.Rarity ?? "UNKNOWN"),
			definition ? Theme.rarity[definition.Rarity] : Color3.fromRGB(220, 225, 250), 22);
		const typeLabel = petType(record);
		if (typeLabel !== undefined) {
			outlinedText(anchor, "Type", typeLabel,
				record.Shiny ? Color3.fromRGB(255, 245, 150) : variantColor(record.Variant), 44);
		}
		anchors.push(anchor);
	}
	return anchors;
}

function updatePetDetails(anchors: Frame[], pets: Model[], camera: Camera) {
	for (let i = 0; i < anchors.size() && i < pets.size(); i++) {
		const pivot = getPivot(pets[i]);
		const bottom = pivot.Position.sub(new Vector3(0, getExtents(pets[i]).Y * 0.58, 0));
		const [projected, onScreen] = camera.WorldToViewportPoint(bottom);
		anchors[i].Visible = onScreen && projected.Z > 0;
		anchors[i].Position = UDim2.fromOffset(projected.X, projected.Y + 6);
	}
}

/** Plays one egg per reward, then reveals the same number of pets in front of the camera. */
export function revealPets(eggTemplate: BasePart, records: PetRecord[], options: RevealOptions) {
	if (!Workspace.CurrentCamera || records.size() === 0) return;

	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	const previousUi: Array<{ gui: ScreenGui | BillboardGui; enabled: boolean }> = [];
	for (const child of playerGui.GetChildren()) {
		if (!child.IsA("ScreenGui") && !child.IsA("BillboardGui")) continue;
		previousUi.push({ gui: child, enabled: child.Enabled });
		child.Enabled = false;
	}

	const revealUi = createRevealGui(options);
	const revealGui = revealUi.gui;
	const eggs: BasePart[] = [];
	const shown: Model[] = [];
	const lights: BasePart[] = [];

	try {
		const camera = Workspace.CurrentCamera;
		if (!camera) return;
		for (const light of createRevealLights(camera)) lights.push(light);

		// Every requested hatch gets its own visible egg.
		for (let i = 0; i < records.size(); i++) {
			const egg = eggTemplate.Clone();
			egg.Name = "LocalEggOpening_" + tostring(i + 1);
			egg.Anchored = true;
			egg.CanCollide = false;
			egg.CanTouch = false;
			egg.CanQuery = false;
			egg.CastShadow = false;
			egg.Parent = camera;
			eggs.push(egg);
		}

		const baseSize = eggTemplate.Size;
		// Keep mass hatches readable without letting neighboring eggs overlap.
		const eggScale = eggs.size() <= 3 ? 1 : eggs.size() <= 8 ? 0.82
			: math.clamp(1.25 / math.sqrt(eggs.size() / 8), 0.34, 0.72);
		const scaledEggSize = baseSize.mul(eggScale);
		// Keep the template's authored orientation; the reveal animation adds a visible rocking tilt on top.
		const eggBaseRotation = eggTemplate.CFrame.Rotation;
		const crackLines: Frame[][] = [];
		for (const egg of eggs) {
			const surface = new Instance("SurfaceGui");
			surface.Name = "EggCracks";
			surface.Face = Enum.NormalId.Front;
			surface.SizingMode = Enum.SurfaceGuiSizingMode.FixedSize;
			surface.CanvasSize = new Vector2(256, 256);
			surface.AlwaysOnTop = true;
			surface.LightInfluence = 0;
			surface.Parent = egg;

			const lines: Frame[] = [];
			for (let stage = 0; stage < 6; stage++) {
				const angle = stage * math.pi / 3;
				for (let segment = 0; segment < 2; segment++) {
					const line = new Instance("Frame");
					line.Name = "CrackLine";
					line.AnchorPoint = new Vector2(0.5, 0.5);
					line.Size = UDim2.fromOffset(3, segment === 0 ? 30 : 22);
					line.Position = UDim2.fromOffset(
						128 + math.cos(angle) * (18 + segment * 22),
						128 + math.sin(angle) * (18 + segment * 22),
					);
					line.Rotation = angle * 180 / math.pi + (segment === 0 ? 0 : 38);
					line.BackgroundColor3 = Color3.fromRGB(45, 30, 25);
					line.BorderSizePixel = 0;
					line.Visible = false;
					line.Parent = surface;
					lines.push(line);
				}
			}
			crackLines.push(lines);
		}

		// Spring-like entrance: eggs scale up from the center of each camera-space cell.
		const eggEntranceStart = os.clock();
		const eggEntranceDuration = options.Fast ? 0.24 : 0.38;
		while (!options.ShouldSkip()) {
			const cameraNow = Workspace.CurrentCamera;
			if (!cameraNow) break;
			const t = math.clamp((os.clock() - eggEntranceStart) / eggEntranceDuration, 0, 1);
			const spring = 1 + math.sin(t * math.pi) * 0.16 - (1 - t) * (1 - t);
			updateRevealLights(lights, cameraNow);
			for (let i = 0; i < eggs.size(); i++) {
				const egg = eggs[i];
				const phase = i * 2.399;
				egg.Size = scaledEggSize.mul(math.max(0.04, spring));
				const position = gridPosition(i, eggs.size(), cameraNow, (1 - t) * -1.1);
				egg.CFrame = cameraNow.CFrame.mul(new CFrame(position))
					.mul(eggBaseRotation)
					.mul(CFrame.Angles(0, 0, math.sin(t * math.pi + phase) * (1 - t) * 0.12));
			}
			if (t >= 1) break;
			RunService.PreRender.Wait();
		}

		// Manual hatching advances only when the player taps. Auto hatch supplies taps itself.
		// Each egg gets a deterministic phase offset so a mass hatch never moves in perfect sync.
		let completedTaps = 0;
		let animationStart = 0;
		const tapAnimationDuration = options.Fast ? 0.14 : 0.22;
		let nextAutoTap = os.clock() + 0.12;
		const wobbleStart = os.clock();
		while (!options.ShouldSkip() && completedTaps < 6) {
			const now = os.clock();
			if (options.Fast && now >= nextAutoTap && animationStart === 0) {
				animationStart = now;
				nextAutoTap = now + tapAnimationDuration;
				revealUi.setTapCount(completedTaps + 1);
			} else if (!options.Fast && options.GetTapCount() > completedTaps && animationStart === 0) {
				animationStart = now;
				revealUi.setTapCount(options.GetTapCount());
			}

			const currentCamera = Workspace.CurrentCamera;
			if (!currentCamera) break;
			updateRevealLights(lights, currentCamera);
			const progress = animationStart > 0
				? math.clamp((now - animationStart) / tapAnimationDuration, 0, 1) : 0;
			const pulse = animationStart > 0 ? math.sin(progress * math.pi) : 0;
			const crackStage = math.min(6, completedTaps + 1);
			for (let i = 0; i < eggs.size(); i++) {
				const egg = eggs[i];
				if (!egg.Parent) continue;
				const phase = i * 2.399;
				const idleTime = now - wobbleStart;
				const idle = math.sin(idleTime * 2.4 + phase) * 0.035;
				const hit = animationStart > 0
					? math.sin(progress * math.pi * 3.2 + phase) * math.exp(-progress * 1.45) : 0;
				const angle = idle + hit * math.rad(48 + crackStage * 3);
				const squash = 1 - pulse * (0.055 + crackStage * 0.006);
				egg.Size = new Vector3(scaledEggSize.X * squash, scaledEggSize.Y * (1 + pulse * 0.025), scaledEggSize.Z * squash);
				const hop = animationStart > 0 ? pulse * 0.12 : math.abs(idle) * 0.3;
				egg.CFrame = currentCamera.CFrame
					.mul(new CFrame(gridPosition(i, eggs.size(), currentCamera, hop)))
					.mul(eggBaseRotation)
					.mul(CFrame.Angles(angle * 0.35, 0, angle));
				if (animationStart > 0) {
					crackLines[i][(crackStage - 1) * 2].Visible = true;
					crackLines[i][(crackStage - 1) * 2 + 1].Visible = true;
				}
			}
			if (animationStart > 0 && progress >= 1) {
				completedTaps++;
				animationStart = 0;
			}
			RunService.PreRender.Wait();
		}
		if (options.ShouldSkip()) return;

		// Final impact: a quick punch-in before the eggs disappear into the pet reveal.
		const crackStart = os.clock();
		const crackDuration = options.Fast ? 0.12 : 0.18;
		while (!options.ShouldSkip()) {
			const cameraNow = Workspace.CurrentCamera;
			if (!cameraNow) break;
			const t = math.clamp((os.clock() - crackStart) / crackDuration, 0, 1);
			const punch = 1 + math.sin(t * math.pi) * 0.22;
			updateRevealLights(lights, cameraNow);
			for (let i = 0; i < eggs.size(); i++) {
				const egg = eggs[i];
				egg.Size = scaledEggSize.mul(punch * (1 - t * 0.18));
				egg.CFrame = cameraNow.CFrame.mul(new CFrame(gridPosition(i, eggs.size(), cameraNow)))
					.mul(eggBaseRotation).mul(CFrame.Angles(0, 0, math.sin(i * 2.399) * 0.08));
			}
			if (t >= 1) break;
			RunService.PreRender.Wait();
		}
		for (const egg of eggs) egg.Destroy();
		eggs.clear();
		if (options.ShouldSkip()) return;

		const currentCamera = Workspace.CurrentCamera;
		if (!currentCamera) return;
		const modelScales: number[] = [];
		for (let i = 0; i < records.size(); i++) {
			const record = records[i];
			const pet = createPetModel(record.PetId, record.Variant);
			pet.Name = "Hatched_" + record.PetId;
			const petParts = preparePet(pet);
			for (const part of petParts) part.CastShadow = false;
			fitToSize(pet, PET_SIZE);
			modelScales.push(pet.GetScale());
			pet.ScaleTo(pet.GetScale() * 0.72);
			const definition = getPet(record.PetId);
			const color = record.Variant !== "Normal" ? variantColor(record.Variant)
				: definition ? Theme.rarity[definition.Rarity] : variantColor("Normal");
			addHighlight(pet, color, 0.72, true, REVEAL_HIGHLIGHT_LIMIT);
			pet.Parent = currentCamera;
			shown.push(pet);
		}
		const petTextAnchors = addPetDetails(revealGui, records);

		// Fast, staggered pop-in with a short bounce. The animation finishes
		// before the dedicated two-second still reveal.
		const entranceDuration = options.Fast ? 0.62 : 0.82;
		const entranceStart = os.clock();
		while (!options.ShouldSkip()) {
			const elapsed = os.clock() - entranceStart;
			const activeCamera = Workspace.CurrentCamera;
			if (!activeCamera || elapsed >= entranceDuration) break;
			updateRevealLights(lights, activeCamera);
			const t = math.clamp(elapsed / entranceDuration, 0, 1);
			const eased = 1 - math.pow(1 - t, 3);
			const bounce = t < 1 ? math.sin(t * math.pi) * 0.16 : 0;
			const scalePop = t < 1
				? 0.72 + 0.36 * eased + math.sin(t * math.pi) * 0.10
				: 1;
			// Every pet uses the same progress value, so none can lag behind another.
			for (let i = 0; i < shown.size(); i++) {
				const pet = shown[i];
				const position = gridPosition(i, shown.size(), activeCamera);
				const enterOffset = (1 - eased) * 1.35;
				const localPosition = new Vector3(position.X, position.Y - enterOffset + bounce, position.Z);
				const worldPosition = activeCamera.CFrame.PointToWorldSpace(localPosition);
				setPetFacing(pet, worldPosition, activeCamera.CFrame.LookVector);
				pet.ScaleTo(modelScales[i] * scalePop);
			}
			updatePetDetails(petTextAnchors, shown, activeCamera);
			RunService.PreRender.Wait();
		}

		// Keep pets still relative to the camera for exactly two seconds.
		// Their camera-space positions and facing stay fixed while the camera moves.
		const stillStart = os.clock();
		while (!options.ShouldSkip() && os.clock() - stillStart < 2) {
			const activeCamera = Workspace.CurrentCamera;
			if (!activeCamera) break;
			updateRevealLights(lights, activeCamera);
			for (let i = 0; i < shown.size(); i++) {
				const position = gridPosition(i, shown.size(), activeCamera);
				const worldPosition = activeCamera.CFrame.PointToWorldSpace(position);
				setPetFacing(shown[i], worldPosition, activeCamera.CFrame.LookVector);
			}
			updatePetDetails(petTextAnchors, shown, activeCamera);
			RunService.PreRender.Wait();
		}

		// Collect: pets shrink and drift down together, like being added to the inventory.
		const collectStart = os.clock();
		const collectDuration = options.Fast ? 0.28 : 0.42;
		while (!options.ShouldSkip()) {
			const elapsed = os.clock() - collectStart;
			const t = math.clamp(elapsed / collectDuration, 0, 1);
			const eased = t * t * (3 - 2 * t);
			const activeCamera = Workspace.CurrentCamera;
			if (!activeCamera) break;
			for (let i = 0; i < shown.size(); i++) {
				const pet = shown[i];
				const position = gridPosition(i, shown.size(), activeCamera);
				const localPosition = new Vector3(position.X, position.Y - eased * 3.8, position.Z);
				const worldPosition = activeCamera.CFrame.PointToWorldSpace(localPosition);
				setPetFacing(pet, worldPosition, activeCamera.CFrame.LookVector);
				pet.ScaleTo(modelScales[i] * math.max(0.025, 1 - eased));
				if (petTextAnchors[i]) petTextAnchors[i].Visible = t < 0.35;
			}
			if (t >= 1) break;
			RunService.PreRender.Wait();
		}
	} finally {
		for (const egg of eggs) if (egg.Parent) egg.Destroy();
		for (const pet of shown) if (pet.Parent) pet.Destroy();
		for (const light of lights) if (light.Parent) light.Destroy();
		if (revealGui.Parent) revealGui.Destroy();
		for (const entry of previousUi) if (entry.gui.Parent) entry.gui.Enabled = entry.enabled;
	}
}
