import { source } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PetRecord, PlayerData } from "shared/data/PlayerData";

/**
 * Cached, reactive view of the local pet inventory and click balance.
 * UI reads these sources instead of deep-copying the whole inventory per binding.
 */
const pets = source<PetRecord[]>([]);
const clicks = source(0);

function applyAll(data: PlayerData) {
	pets([...(data.Pets ?? [])]);
	clicks(data.Clicks ?? 0);
}

let connected = false;
function init() {
	if (connected) return;
	connected = true;
	PlayerDataController.onChanged.connect((data, action) => {
		if (action.Type === "Init") applyAll(data);
		else if (action.Path[0] === "Pets") pets([...(data.Pets ?? [])]);
		else if (action.Path[0] === "Clicks") clicks(data.Clicks ?? 0);
	});
	const current = PlayerDataController.getData();
	if (current) applyAll(current);
}

export const PetInventory = { pets, clicks, init };
