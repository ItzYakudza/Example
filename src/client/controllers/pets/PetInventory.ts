import { source } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PetRecord, PlayerData } from "shared/data/PlayerData";
import { getUpgradeLevel } from "shared/config/Upgrades";
import { BASE_EQUIPPED_PETS, BASE_PET_INVENTORY, equippedPetLimit, petInventoryLimit } from "shared/config/Pets";

/**
 * Cached, reactive view of the local pet inventory, click balance and egg-amount upgrade.
 * UI reads these sources instead of deep-copying the whole inventory per binding.
 */
const pets = source<PetRecord[]>([]);
const clicks = source(0);
const eggLevel = source(0);
const equippedLimit = source(BASE_EQUIPPED_PETS);
const storageLimit = source(BASE_PET_INVENTORY);

function applyAll(data: PlayerData) {
	pets([...(data.Pets ?? [])]);
	clicks(data.Clicks ?? 0);
	eggLevel(getUpgradeLevel(data, "EggOpenAmount"));
	equippedLimit(equippedPetLimit(getUpgradeLevel(data, "EquipPets")));
	storageLimit(petInventoryLimit(getUpgradeLevel(data, "PetStorage")));
}

let connected = false;
function init() {
	if (connected) return;
	connected = true;
	PlayerDataController.onChanged.connect((data, action) => {
		if (action.Type === "Init") applyAll(data);
		else if (action.Path[0] === "Pets") pets([...(data.Pets ?? [])]);
		else if (action.Path[0] === "Clicks") clicks(data.Clicks ?? 0);
		else if (action.Path[0] === "Upgrades") {
			eggLevel(getUpgradeLevel(data, "EggOpenAmount"));
			equippedLimit(equippedPetLimit(getUpgradeLevel(data, "EquipPets")));
			storageLimit(petInventoryLimit(getUpgradeLevel(data, "PetStorage")));
		}
	});
	const current = PlayerDataController.getData();
	if (current) applyAll(current);
}

export const PetInventory = { pets, clicks, eggLevel, equippedLimit, storageLimit, init };
