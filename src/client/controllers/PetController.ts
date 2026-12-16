import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import { PetHatchController } from "client/controllers/pets/PetHatchController";
import { PetFollowerController } from "client/controllers/pets/PetFollowerController";
import { PetInventory } from "client/controllers/pets/PetInventory";
import { UserInputService } from "@rbxts/services";
import { UiStore } from "client/ui/stores/UiStore";
import { OverlayController, OverlayObject } from "client/controllers/OverlayController";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import type { PetVariant } from "shared/config/Pets";
import { PetRarity, getPet, getPetByName, getPetMultiplier } from "shared/config/Pets";
import { formatCompact } from "shared/utils/FormatNumber";

export interface PetOverlayPreview {
	PetName: string;
	Variant: PetVariant;
	Shiny: boolean;
	Rarity: PetRarity;
}

export type PetOverlaySource = string | PetOverlayPreview;

const PET_OVERLAY_GOLD = new ColorSequence([
	new ColorSequenceKeypoint(0, Color3.fromRGB(255, 244, 165)),
	new ColorSequenceKeypoint(0.5, Color3.fromRGB(255, 205, 75)),
	new ColorSequenceKeypoint(1, Color3.fromRGB(235, 155, 35)),
]);
const PET_OVERLAY_SHINY = new ColorSequence([
	new ColorSequenceKeypoint(0, Color3.fromRGB(255, 255, 255)),
	new ColorSequenceKeypoint(0.5, Color3.fromRGB(255, 225, 125)),
	new ColorSequenceKeypoint(1, Color3.fromRGB(255, 255, 255)),
]);

/** Binds the shared pet tooltip to any GuiObject. A string is an inventory UUID; otherwise pass preview data. */
function bindPetOverlay(target: GuiObject, source: PetOverlaySource): OverlayObject {
	const overlay = OverlayController.Bind(target, tooltip => {
		const record = typeIs(source, "string") ? PetInventory.getPet(source) : undefined;
		const preview = typeIs(source, "string") ? undefined : source;
		const definition = record
			? getPet(record.PetId)
			: preview
				? getPetByName(preview.PetName)
				: undefined;
		const petName = record ? definition?.Name ?? record.PetId : preview?.PetName ?? "Unknown";
		const rarity = definition?.Rarity ?? preview?.Rarity ?? "Common";
		const variant = record?.Variant ?? preview?.Variant ?? "Normal";
		const shiny = record?.Shiny ?? preview?.Shiny ?? false;

		tooltip.AddBlock("Title", petName, {
			textSize: 30,
			strokeThickness: 0,
			textColor: Color3.fromRGB(40, 40, 40),
		});
		tooltip.AddBlock("Rarity", rarity, {
			textSize: 20,
			strokeThickness: 3,
			strokeColor: Color3.fromRGB(0, 0, 0),
			textColor: Color3.fromRGB(255, 255, 255),
			gradient: Theme.rarity[rarity],
		});
		tooltip.AddBlock("Variant", variant === "Gold" ? "Golden" : variant === "Rainbow" ? "Rainbow" : "", {
			textSize: 20,
			textColor: Color3.fromRGB(255, 255, 255),
			strokeThickness: 3,
			strokeColor: Color3.fromRGB(0, 0, 0),
			rainbow: variant === "Rainbow",
			gradient: variant === "Gold" ? PET_OVERLAY_GOLD : undefined,
		});
		tooltip.AddBlock("Shiny", shiny ? "Shiny" : "", {
			textSize: 20,
			textColor: Color3.fromRGB(255, 255, 255),
			gradient: PET_OVERLAY_SHINY,
			textShine: shiny,
			shineAnimation: shiny,
		});

		if (definition) {
			tooltip.AddBlock("Div");
			tooltip.AddIconTextBlock(
				"Power",
				"x" + formatCompact(getPetMultiplier({
					PetId: definition.Id,
					Equipped: record?.Equipped ?? false,
					Variant: variant,
					Shiny: shiny,
				})),
				Assets.baseCurrency,
				{ textSize: 21, textColor: Color3.fromRGB(255, 255, 255), font: Enum.Font.FredokaOne, iconSize: 25, iconSide: "Left" },
			);
		}
		if (record?.Locked) tooltip.AddBlock("Lock", "Locked", { textSize: 20, textColor: Color3.fromRGB(255, 200, 66), strokeThickness: 2.5 });
	});

	overlay.SetBackgroundColor(Color3.fromRGB(255, 255, 255));
	overlay.SetBackgroundGradient(Color3.fromRGB(222, 228, 244));
	overlay.SetTextOutlineColor(Color3.fromRGB(0, 0, 0));
	overlay.SetRarityColor(Theme.rarity[(typeIs(source, "string") ? getPet(PetInventory.getPet(source)?.PetId ?? "")?.Rarity : source.Rarity) ?? "Common"].Keypoints[1].Value);
	return overlay;
}

let lifecycle = new Connector();

export const PetController: ServiceModule & {
	pets: typeof PetInventory.pets;
	petIds: typeof PetInventory.petIds;
	equippedPetIds: typeof PetInventory.equippedPetIds;
	inventoryPetIds: typeof PetInventory.inventoryPetIds;
	getPet: typeof PetInventory.getPet;
	getPetVisual: typeof PetInventory.getPetVisual;
	clicks: typeof PetInventory.clicks;
	equippedLimit: typeof PetInventory.equippedLimit;
	storageLimit: typeof PetInventory.storageLimit;
	newPetCount: typeof PetInventory.newPetCount;
	clearNewPetCount(): void;
	toggleInventory(): void;
	selectedEgg: typeof PetHatchController.selectedEgg;
	busy: typeof PetHatchController.busy;
	revealing: typeof PetHatchController.revealing;
	resultPets: typeof PetHatchController.resultPets;
	resultMessage: typeof PetHatchController.resultMessage;
	resultVersion: typeof PetHatchController.resultVersion;
	autoHatch: typeof PetHatchController.autoHatch;
	/** `choice` is the hatch button number (1..3); the server decides how many eggs it opens. */
	openEgg(id: string, choice: number): void;
	hatch(choice: number): void;
	setEquipped(id: string, equipped: boolean): void;
	setPetLocked(id: string, locked: boolean): void;
	setStackLocked(stackId: string, locked: boolean): void;
	deletePets(ids: string[]): void;
	deleteUnequippedPets(): void;
	setMessage(message: string): void;
	equipBest(): void;
	unequipAll(): void;
	startAutoHatch(): void;
	stopAutoHatch(): void;
	bindPetOverlay(target: GuiObject, source: PetOverlaySource): OverlayObject;
} = {
	Id: "PetController",
	DependsOn: ["PlayerDataController", "PlayerStateController"],
	pets: PetInventory.pets,
	petIds: PetInventory.petIds,
	equippedPetIds: PetInventory.equippedPetIds,
	inventoryPetIds: PetInventory.inventoryPetIds,
	getPet: PetInventory.getPet,
	getPetVisual: PetInventory.getPetVisual,
	clicks: PetInventory.clicks,
	equippedLimit: PetInventory.equippedLimit,
	storageLimit: PetInventory.storageLimit,
	newPetCount: PetInventory.newPetCount,
	selectedEgg: PetHatchController.selectedEgg,
	busy: PetHatchController.busy,
	revealing: PetHatchController.revealing,
	resultPets: PetHatchController.resultPets,
	resultMessage: PetHatchController.resultMessage,
	resultVersion: PetHatchController.resultVersion,
	autoHatch: PetHatchController.autoHatch,
	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		lifecycle.connect(UserInputService.InputBegan, (input) => {
			if (input.KeyCode !== Enum.KeyCode.F) return;
			if (UserInputService.GetFocusedTextBox()) return;

			// Ignore the key while another modal is active or transitioning; never queue it.
			if (UiStore.isTransitioning()) return;
			if (PetHatchController.panelOpen() || PetHatchController.busy() || PetHatchController.revealing()) return;

			this.toggleInventory();
		});
		PetHatchController.init();
		PetFollowerController.init();
		lifecycle.own(Network.onClient("PetNotice", message => PetHatchController.setMessage(message)));
	},
	Start() {
		lifecycle.spawn(() => PetFollowerController.start());
		PetHatchController.start();
	},
	Destroy() {
		lifecycle.dispose();
		lifecycle = new Connector();
		PetHatchController.destroy();
		PetFollowerController.destroy();
		PetInventory.destroy();
	},
	openEgg(id: string, choice: number) { PetHatchController.openEgg(id, choice); },
	hatch(choice: number) { PetHatchController.hatch(choice); },
	setEquipped(id: string, equipped: boolean) { Network.fireServer("SetPetEquipped", id, equipped); },
	setPetLocked(id: string, locked: boolean) { Network.fireServer("SetPetLocked", id, locked); },
	setStackLocked(stackId: string, locked: boolean) { Network.fireServer("SetPetStackLocked", stackId, locked); },
	deletePets(ids: string[]) { if (ids.size() > 0) Network.fireServer("DeletePets", ids); },
	deleteUnequippedPets() { Network.fireServer("DeleteUnequippedPets"); },
	equipBest() { Network.fireServer("EquipBestPets"); },
	unequipAll() { Network.fireServer("UnequipAllPets"); },
	startAutoHatch() { PetHatchController.startAutoHatch(); },
	stopAutoHatch() { PetHatchController.stopAutoHatch(); },
	setMessage(message: string) { PetHatchController.setMessage(message); },
	bindPetOverlay(target: GuiObject, source: PetOverlaySource) { return bindPetOverlay(target, source); },
	clearNewPetCount() { PetInventory.clearNewPetCount(); },
	toggleInventory() {
		const wasOpen = UiStore.isOpen("pets")();
		if (UiStore.toggle("pets") && !wasOpen) PetInventory.clearNewPetCount();
	},
};
