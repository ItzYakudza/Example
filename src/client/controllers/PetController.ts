import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import { PetHatchController } from "client/controllers/pets/PetHatchController";
import { PetFollowerController } from "client/controllers/pets/PetFollowerController";
import { PetInventory } from "client/controllers/pets/PetInventory";
import { UserInputService } from "@rbxts/services";
import { UiStore } from "client/ui/stores/UiStore";

let lifecycle = new Connector();
let pendingInventoryToggles = 0;
let processingInventoryToggles = false;

function requestInventoryToggle(toggle: () => void) {
	if (!UiStore.isTransitioning()) {
		toggle();
		return;
	}

	pendingInventoryToggles++;
	if (processingInventoryToggles) return;
	processingInventoryToggles = true;

	lifecycle.spawn(() => {
		while (pendingInventoryToggles > 0 && lifecycle.isConnected()) {
			while (UiStore.isTransitioning() && lifecycle.isConnected()) task.wait();
			if (!lifecycle.isConnected()) break;
			pendingInventoryToggles--;
			toggle();
		}
		processingInventoryToggles = false;
	});
}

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
} = {
	Id: "PetController",
	DependsOn: ["PlayerDataController"],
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
			requestInventoryToggle(() => this.toggleInventory());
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
		pendingInventoryToggles = 0;
		processingInventoryToggles = false;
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
	clearNewPetCount() { PetInventory.clearNewPetCount(); },
	toggleInventory() {
		const wasOpen = UiStore.isOpen("pets")();
		if (UiStore.toggle("pets") && !wasOpen) PetInventory.clearNewPetCount();
	},
};
