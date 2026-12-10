import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { PetHatchController } from "client/controllers/pets/PetHatchController";
import { PetFollowerController } from "client/controllers/pets/PetFollowerController";
import { PetInventory } from "client/controllers/pets/PetInventory";

export const PetController: ServiceModule & {
	pets: typeof PetInventory.pets;
	clicks: typeof PetInventory.clicks;
	selectedEgg: typeof PetHatchController.selectedEgg;
	busy: typeof PetHatchController.busy;
	revealing: typeof PetHatchController.revealing;
	resultPets: typeof PetHatchController.resultPets;
	resultMessage: typeof PetHatchController.resultMessage;
	resultVersion: typeof PetHatchController.resultVersion;
	autoHatch: typeof PetHatchController.autoHatch;
	openEgg(id: string, count: number): void;
	hatch(count: number): void;
	setEquipped(id: string, equipped: boolean): void;
	setPetLocked(id: string, locked: boolean): void;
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
	clicks: PetInventory.clicks,
	selectedEgg: PetHatchController.selectedEgg,
	busy: PetHatchController.busy,
	revealing: PetHatchController.revealing,
	resultPets: PetHatchController.resultPets,
	resultMessage: PetHatchController.resultMessage,
	resultVersion: PetHatchController.resultVersion,
	autoHatch: PetHatchController.autoHatch,
	Init() {
		PetHatchController.init();
		PetFollowerController.init();
		Network.onClient("PetNotice", message => PetHatchController.setMessage(message));
	},
	Start() {
		task.spawn(() => PetFollowerController.start());
		PetHatchController.start();
	},
	openEgg(id: string, count: number) { PetHatchController.openEgg(id, count); },
	hatch(count: number) { PetHatchController.hatch(count); },
	setEquipped(id: string, equipped: boolean) { Network.fireServer("SetPetEquipped", id, equipped); },
	setPetLocked(id: string, locked: boolean) { Network.fireServer("SetPetLocked", id, locked); },
	deletePets(ids: string[]) { if (ids.size() > 0) Network.fireServer("DeletePets", ids); },
	deleteUnequippedPets() { Network.fireServer("DeleteUnequippedPets"); },
	equipBest() { Network.fireServer("EquipBestPets"); },
	unequipAll() { Network.fireServer("UnequipAllPets"); },
	startAutoHatch() { PetHatchController.startAutoHatch(); },
	stopAutoHatch() { PetHatchController.stopAutoHatch(); },
	setMessage(message: string) { PetHatchController.setMessage(message); },
};
