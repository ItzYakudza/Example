import { RunService, Workspace } from "@rbxts/services";
import { getPet } from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import { Theme } from "client/ui/theme/Theme";
import {
	REVEAL_HIGHLIGHT_LIMIT, addHighlight, createPetModel, fitToSize, getPrimary, preparePet, setPivot, variantColor,
} from "./PetVisuals";

const COLUMNS = 4;
const PET_SIZE = 2.2;

export interface RevealOptions {
	/** Shorter animation, used by auto-hatch. */
	Fast: boolean;
	/** Polled every frame; returning true ends the animation immediately. */
	ShouldSkip: () => boolean;
}

function buildLabel(record: PetRecord, adornee: BasePart): BillboardGui | undefined {
	const definition = getPet(record.PetId);
	if (!definition) return undefined;
	const tags: string[] = [];
	if (record.Variant !== "Normal") tags.push(string.upper(record.Variant));
	if (record.Shiny) tags.push("SHINY");

	const gui = new Instance("BillboardGui");
	gui.Name = "PetRevealLabel";
	gui.Adornee = adornee;
	gui.Size = UDim2.fromOffset(180, 54);
	gui.StudsOffset = new Vector3(0, 2, 0);
	gui.AlwaysOnTop = true;
	gui.LightInfluence = 0;

	const name = new Instance("TextLabel");
	name.Size = UDim2.fromScale(1, 0.55);
	name.BackgroundTransparency = 1;
	name.Text = definition.Name;
	name.TextSize = 24;
	name.FontFace = Theme.fonts.display;
	name.TextColor3 = Theme.rarity[definition.Rarity];
	name.TextStrokeColor3 = Theme.colors.textOutline;
	name.TextStrokeTransparency = 0;
	name.Parent = gui;

	const detail = new Instance("TextLabel");
	detail.Position = UDim2.fromScale(0, 0.55);
	detail.Size = UDim2.fromScale(1, 0.45);
	detail.BackgroundTransparency = 1;
	detail.Text = tags.size() > 0 ? tags.join(" • ") : string.upper(definition.Rarity);
	detail.TextSize = 16;
	detail.FontFace = Theme.fonts.bold;
	detail.TextColor3 = record.Variant !== "Normal" ? variantColor(record.Variant) : Color3.fromRGB(225, 232, 250);
	detail.TextStrokeColor3 = Theme.colors.textOutline;
	detail.TextStrokeTransparency = 0;
	detail.Parent = gui;

	gui.Parent = adornee;
	return gui;
}

/** Plays the egg-shake and the reveal of `records` in front of the camera. Yields until finished. */
export function revealPets(eggTemplate: BasePart, records: PetRecord[], options: RevealOptions) {
	if (!Workspace.CurrentCamera || records.size() === 0) return;

	const shakeTime = options.Fast ? 0.45 : 0.9;
	const showTime = options.Fast ? 1.1 : 2.3;

	const egg = eggTemplate.Clone();
	egg.Name = "LocalEggOpening";
	egg.Anchored = true;
	egg.CanCollide = false;
	egg.CanTouch = false;
	egg.CanQuery = false;
	egg.Parent = Workspace.CurrentCamera;
	const baseSize = eggTemplate.Size;

	const shakeStart = os.clock();
	while (!options.ShouldSkip() && egg.Parent) {
		const progress = math.clamp((os.clock() - shakeStart) / shakeTime, 0, 1);
		const camera = Workspace.CurrentCamera;
		if (!camera) break;
		const roll = math.sin(progress * 38) * math.rad(14) * (0.25 + progress);
		egg.Size = baseSize.mul(0.58 + progress * 0.42);
		egg.CFrame = camera.CFrame.mul(new CFrame(0, -0.15, -8)).mul(CFrame.Angles(0, 0, roll));
		if (progress >= 1) break;
		RunService.RenderStepped.Wait();
	}
	egg.Destroy();
	if (options.ShouldSkip()) return;

	const camera = Workspace.CurrentCamera;
	if (!camera) return;
	const shown: Instance[] = [];
	for (const record of records) {
		const pet = createPetModel(record.PetId, record.Variant);
		pet.Name = "Hatched_" + record.PetId;
		preparePet(pet);
		fitToSize(pet, PET_SIZE);
		const definition = getPet(record.PetId);
		const color = record.Variant !== "Normal" ? variantColor(record.Variant)
			: definition ? Theme.rarity[definition.Rarity] : variantColor("Normal");
		addHighlight(pet, color, 0.72, true, REVEAL_HIGHLIGHT_LIMIT);
		pet.Parent = camera;
		const primary = getPrimary(pet);
		if (primary) buildLabel(record, primary);
		shown.push(pet);
	}

	const rows = math.ceil(shown.size() / COLUMNS);
	const showStart = os.clock();
	while (!options.ShouldSkip()) {
		const elapsed = os.clock() - showStart;
		const currentCamera = Workspace.CurrentCamera;
		if (!currentCamera || elapsed >= showTime) break;
		const pop = math.clamp(elapsed / 0.25, 0, 1);
		for (let i = 0; i < shown.size(); i++) {
			const row = math.floor(i / COLUMNS);
			const inRow = math.min(COLUMNS, shown.size() - row * COLUMNS);
			const x = ((i % COLUMNS) - (inRow - 1) / 2) * 3;
			const y = ((rows - 1) / 2 - row) * 3 + math.sin(elapsed * 4 + i * 1.3) * 0.2 - 0.25;
			const offset = new CFrame(x, y * pop, -9 - (1 - pop) * 3);
			setPivot(shown[i], currentCamera.CFrame.mul(offset).mul(CFrame.Angles(0, elapsed * 0.85 + i * 0.7, 0)));
		}
		RunService.RenderStepped.Wait();
	}
	for (const pet of shown) pet.Destroy();
}
