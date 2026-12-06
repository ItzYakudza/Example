import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { PetHatchController } from "client/controllers/pets/PetHatchController";
import { PetFollowerController } from "client/controllers/pets/PetFollowerController";

export const PetController: ServiceModule & {
 selectedEgg: typeof PetHatchController.selectedEgg;
 busy: typeof PetHatchController.busy;
 resultPets: typeof PetHatchController.resultPets;
 resultMessage: typeof PetHatchController.resultMessage;
 resultVersion: typeof PetHatchController.resultVersion;
 autoHatch: typeof PetHatchController.autoHatch;
 openEgg(id: string, count: number): void;
 hatch(count: number): void;
 setEquipped(id: string, equipped: boolean): void;
 setPetLocked(id: string, locked: boolean): void;
 deletePets(ids: string[]): void;
 setMessage(message: string): void;
 equipBest(): void;
 unequipAll(): void;
 startAutoHatch(): void;
 stopAutoHatch(): void;
} = {
 Id: "PetController",
 DependsOn: ["PlayerDataController"],
 selectedEgg: PetHatchController.selectedEgg,
 busy: PetHatchController.busy,
 resultPets: PetHatchController.resultPets,
 resultMessage: PetHatchController.resultMessage,
 resultVersion: PetHatchController.resultVersion,
 autoHatch: PetHatchController.autoHatch,
 Init() {
  PetHatchController.init();
  PetFollowerController.init();
 },
 openEgg(id: string, count: number) { PetHatchController.openEgg(id, count); },
 hatch(count: number) { PetHatchController.hatch(count); },
 setEquipped(id: string, equipped: boolean) { Network.fireServer("SetPetEquipped", id, equipped); },
 setPetLocked(id: string, locked: boolean) { Network.fireServer("SetPetLocked", id, locked); },
 deletePets(ids: string[]) { if (ids.size() > 0) Network.fireServer("DeletePets", ids); },
 equipBest() { Network.fireServer("EquipBestPets"); },
 unequipAll() { Network.fireServer("UnequipAllPets"); },
 startAutoHatch() { PetHatchController.startAutoHatch(); },
 stopAutoHatch() { PetHatchController.stopAutoHatch(); },
 setMessage(message: string) { PetHatchController.setMessage(message); },
};
