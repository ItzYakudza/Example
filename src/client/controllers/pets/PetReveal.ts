import { Players, RunService, Workspace } from "@rbxts/services";
import { getPet } from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import { Theme } from "client/ui/theme/Theme";
import {
	REVEAL_HIGHLIGHT_LIMIT, addHighlight, createPetModel, fitToSize, getExtents, getPivot, preparePet, setPivot, variantColor,
} from "./PetVisuals";

const COLUMNS = 4;
const PET_SIZE = 2.2;
const GRID_SPACING = 3;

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
	/** Polled every frame; returning true ends the animation immediately. */
	ShouldSkip: () => boolean;
	/** Stops auto-hatch without skipping the current reveal. */
	StopAuto: () => void;
}

function gridPosition(index: number, total: number, lift = 0): Vector3 {
	const row = math.floor(index / COLUMNS);
	const inRow = math.min(COLUMNS, total - row * COLUMNS);
	const column = index % COLUMNS;
	const rows = math.ceil(total / COLUMNS);
	const x = (column - (inRow - 1) / 2) * GRID_SPACING;
	const y = ((rows - 1) / 2 - row) * GRID_SPACING + lift;
	return new Vector3(x, y, -9);
}

function petType(record: PetRecord): string {
	const variant = record.Variant ?? "Normal";
	if (record.Shiny) return variant === "Normal" ? "SHINY" : "SHINY " + string.upper(variant);
	return variant === "Normal" ? "NORMAL" : string.upper(variant);
}

function createRevealGui(options: RevealOptions): ScreenGui {
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	const gui = new Instance("ScreenGui");
	gui.Name = "PetRevealUI";
	gui.ResetOnSpawn = false;
	gui.IgnoreGuiInset = true;
	gui.DisplayOrder = 1000;
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;

	if (options.Fast) {
		const stopButton = new Instance("TextButton");
		stopButton.Name = "StopAuto";
		stopButton.Size = UDim2.fromOffset(190, 54);
		stopButton.Position = new UDim2(0.5, 0, 1, -18);
		stopButton.AnchorPoint = new Vector2(0.5, 1);
		stopButton.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		stopButton.BorderSizePixel = 0;
		stopButton.AutoButtonColor = false;
		stopButton.Text = "STOP AUTO";
		stopButton.TextSize = 25;
		stopButton.TextColor3 = Color3.fromRGB(255, 255, 255);
		stopButton.FontFace = Theme.fonts.display;
		stopButton.ZIndex = 20;
		stopButton.Activated.Connect(() => {
			options.StopAuto();
			stopButton.Destroy();
		});
		const corner = new Instance("UICorner");
		corner.CornerRadius = new UDim(0, Theme.sizes.cornerButton);
		corner.Parent = stopButton;
		const stroke = new Instance("UIStroke");
		stroke.Color = Theme.colors.outline;
		stroke.Thickness = Theme.sizes.stroke;
		stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
		stroke.Parent = stopButton;
		const gradient = new Instance("UIGradient");
		gradient.Color = Theme.gradients.red;
		gradient.Rotation = 90;
		gradient.Parent = stopButton;
		const textStroke = new Instance("UIStroke");
		textStroke.Color = Theme.colors.textOutline;
		textStroke.Thickness = Theme.sizes.textStroke;
		textStroke.LineJoinMode = Enum.LineJoinMode.Bevel;
		textStroke.Parent = stopButton;
		stopButton.Parent = gui;
	}

	const details = new Instance("Frame");
	details.Name = "PetDetails";
	details.Size = UDim2.fromScale(1, 1);
	details.BackgroundTransparency = 1;
	details.Parent = gui;
	gui.Parent = playerGui;
	return gui;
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
		outlinedText(anchor, "Type", petType(record),
			record.Shiny ? Color3.fromRGB(255, 245, 150) : variantColor(record.Variant), 44);
		anchors.push(anchor);
	}
	return anchors;
}

function updatePetDetails(anchors: Frame[], pets: Instance[], camera: Camera) {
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

	const revealGui = createRevealGui(options);
	const shakeTime = options.Fast ? 0.45 : 0.9;
	const showTime = options.Fast ? 1.1 : 2.3;
	const eggs: BasePart[] = [];
	const shown: Instance[] = [];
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
		const shakeStart = os.clock();
		while (!options.ShouldSkip() && eggs.size() > 0) {
			const progress = math.clamp((os.clock() - shakeStart) / shakeTime, 0, 1);
			const currentCamera = Workspace.CurrentCamera;
			if (!currentCamera) break;
			updateRevealLights(lights, currentCamera);
			for (let i = 0; i < eggs.size(); i++) {
				const egg = eggs[i];
				if (!egg.Parent) continue;
				const roll = math.sin(progress * 38 + i * 0.35) * math.rad(14) * (0.25 + progress);
				egg.Size = baseSize.mul(0.58 + progress * 0.42);
				egg.CFrame = currentCamera.CFrame.mul(new CFrame(gridPosition(i, eggs.size()))).mul(CFrame.Angles(0, 0, roll));
			}
			if (progress >= 1) break;
			RunService.RenderStepped.Wait();
		}
		for (const egg of eggs) egg.Destroy();
		eggs.clear();
		if (options.ShouldSkip()) return;

		const currentCamera = Workspace.CurrentCamera;
		if (!currentCamera) return;
		for (let i = 0; i < records.size(); i++) {
			const record = records[i];
			const pet = createPetModel(record.PetId, record.Variant);
			pet.Name = "Hatched_" + record.PetId;
			const petParts = preparePet(pet);
			for (const part of petParts) part.CastShadow = false;
			fitToSize(pet, PET_SIZE);
			const definition = getPet(record.PetId);
			const color = record.Variant !== "Normal" ? variantColor(record.Variant)
				: definition ? Theme.rarity[definition.Rarity] : variantColor("Normal");
			addHighlight(pet, color, 0.72, true, REVEAL_HIGHLIGHT_LIMIT);
			pet.Parent = currentCamera;
			shown.push(pet);
		}
		const petTextAnchors = addPetDetails(revealGui, records);

		const showStart = os.clock();
		while (!options.ShouldSkip()) {
			const elapsed = os.clock() - showStart;
			const activeCamera = Workspace.CurrentCamera;
			if (!activeCamera || elapsed >= showTime) break;
			updateRevealLights(lights, activeCamera);
			const pop = math.clamp(elapsed / 0.25, 0, 1);
			for (let i = 0; i < shown.size(); i++) {
				const position = gridPosition(i, shown.size(), math.sin(elapsed * 4 + i * 1.3) * 0.2 - 0.25);
				const offset = new CFrame(position.X * pop, position.Y * pop, -9 - (1 - pop) * 3);
				setPivot(shown[i], activeCamera.CFrame.mul(offset).mul(CFrame.Angles(0, elapsed * 0.85 + i * 0.7, 0)));
			}
			updatePetDetails(petTextAnchors, shown, activeCamera);
			RunService.RenderStepped.Wait();
		}
	} finally {
		for (const egg of eggs) if (egg.Parent) egg.Destroy();
		for (const pet of shown) if (pet.Parent) pet.Destroy();
		for (const light of lights) if (light.Parent) light.Destroy();
		if (revealGui.Parent) revealGui.Destroy();
		for (const entry of previousUi) if (entry.gui.Parent) entry.gui.Enabled = entry.enabled;
	}
}
