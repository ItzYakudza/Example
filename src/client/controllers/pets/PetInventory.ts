import { source } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import type { PlayerData } from "shared/data/PlayerData";
import type { PetRecord } from "shared/data/PetStacks";
import { flattenPetStacks } from "shared/data/PetStacks";
import { getUpgradeLevel } from "shared/config/Upgrades";
import { extraStorageSlots } from "shared/config/Monetization";
import { BASE_EQUIPPED_PETS, BASE_PET_INVENTORY, equippedPetLimit, petInventoryLimit } from "shared/config/Pets";

export interface PetVisualData {
	PetId: string;
	Variant: PetRecord["Variant"];
	Shiny: boolean;
}

type PetRecordSource = ReturnType<typeof source<PetRecord | undefined>>;
type PetVisualSource = ReturnType<typeof source<PetVisualData | undefined>>;

/**
 * Reactive inventory snapshot plus per-pet sources.
 * The initial profile builds the maps once; later Pets updates reconcile by instance Id so
 * cards for unchanged pets keep their sources and ViewportFrames.
 */
const pets = source<PetRecord[]>([]);
const petIds = source<string[]>([]);
const equippedPetIds = source<string[]>([]);
const inventoryPetIds = source<string[]>([]);
const clicks = source(0);
const eggLevel = source(0);
const equippedLimit = source<number>(BASE_EQUIPPED_PETS);
const storageLimit = source<number>(BASE_PET_INVENTORY);
const newPetCount = source(0);
type StringListSource = typeof petIds;

const recordsById = new Map<string, PetRecordSource>();
const visualsById = new Map<string, PetVisualSource>();
let hasInitialSnapshot = false;

function sameRecord(left: PetRecord, right: PetRecord): boolean {
	return (
		left.Id === right.Id &&
		left.PetId === right.PetId &&
		left.AcquiredAt === right.AcquiredAt &&
		left.Equipped === right.Equipped &&
		left.EquippedAt === right.EquippedAt &&
		left.Variant === right.Variant &&
		left.Shiny === right.Shiny &&
		left.Locked === right.Locked
	);
}

function visualData(record: PetRecord): PetVisualData {
	return { PetId: record.PetId, Variant: record.Variant ?? "Normal", Shiny: record.Shiny === true };
}

function sameVisual(left: PetVisualData, right: PetVisualData): boolean {
	return left.PetId === right.PetId && left.Variant === right.Variant && left.Shiny === right.Shiny;
}

function setIds(target: StringListSource, updatedIds: string[]) {
	const current = target() ?? [];
	if (current.size() === updatedIds.size() && current.every((id, index) => id === updatedIds[index])) return;
	target(updatedIds);
}

/** Incrementally reconcile the authoritative array received through DataUpdate. */
function syncPets(nextPets: PetRecord[], countNewPets = false) {
	const nextIds: string[] = [];
	let addedCount = 0;
	const nextEquippedIds: string[] = [];
	const nextInventoryIds: string[] = [];
	const retained = new Set<string>();

	for (const record of nextPets) {
		retained.add(record.Id);
		nextIds.push(record.Id);
		if (record.Equipped) nextEquippedIds.push(record.Id);
		else nextInventoryIds.push(record.Id);

		const existingRecord = recordsById.get(record.Id);
		if (existingRecord) {
			const previous = existingRecord();
			if (!previous || !sameRecord(previous, record)) existingRecord(record);

			const nextVisual = visualData(record);
			const existingVisual = visualsById.get(record.Id);
			const previousVisual = existingVisual?.();
			if (existingVisual && (!previousVisual || !sameVisual(previousVisual, nextVisual))) existingVisual(nextVisual);
		} else {
			if (countNewPets) addedCount++;
			recordsById.set(record.Id, source<PetRecord | undefined>(record));
			visualsById.set(record.Id, source<PetVisualData | undefined>(visualData(record)));
		}
	}

	if (addedCount > 0) newPetCount(newPetCount() + addedCount);

	for (const [id] of recordsById) {
		if (retained.has(id)) continue;
		recordsById.delete(id);
		visualsById.delete(id);
	}

	// Keyed Vide lists create/remove/move only the cards whose membership changed.
	setIds(petIds, nextIds);
	setIds(equippedPetIds, nextEquippedIds);
	setIds(inventoryPetIds, nextInventoryIds);
	// Keep the full snapshot API for hatch capacity checks and existing controller consumers.
	pets([...nextPets]);
}

function getPet(id: string): PetRecord | undefined { return recordsById.get(id)?.(); }
function getPetVisual(id: string): PetVisualData | undefined { return visualsById.get(id)?.(); }

function applyAll(data: PlayerData) {
	syncPets(flattenPetStacks(data.Pets));
	hasInitialSnapshot = true;
	clicks(data.Clicks ?? 0);
	eggLevel(getUpgradeLevel(data, "EggOpenAmount"));
	equippedLimit(equippedPetLimit(getUpgradeLevel(data, "EquipPets")));
	storageLimit(petInventoryLimit(getUpgradeLevel(data, "PetStorage"), extraStorageSlots(data)));
}

let connected = false;
let disconnectChanged: (() => void) | undefined;
function init() {
	if (connected) return;
	connected = true;
	disconnectChanged = PlayerDataController.onChanged.connect((data, action) => {
		if (action.Type === "Init") applyAll(data);
		else if (action.Path[0] === "Pets") syncPets(flattenPetStacks(data.Pets), hasInitialSnapshot);
		else if (action.Path[0] === "Clicks") clicks(data.Clicks ?? 0);
		else if (action.Path[0] === "Upgrades") {
			eggLevel(getUpgradeLevel(data, "EggOpenAmount"));
			equippedLimit(equippedPetLimit(getUpgradeLevel(data, "EquipPets")));
			storageLimit(petInventoryLimit(getUpgradeLevel(data, "PetStorage"), extraStorageSlots(data)));
		}
		else if (action.Path[0] === "GamePasses") {
			storageLimit(petInventoryLimit(getUpgradeLevel(data, "PetStorage"), extraStorageSlots(data)));
		}
	});
	const current = PlayerDataController.getData();
	if (current) applyAll(current);
}

export const PetInventory = {
	pets, petIds, equippedPetIds, inventoryPetIds, clicks, eggLevel, equippedLimit, storageLimit,
	getPet, getPetVisual, newPetCount,
	clearNewPetCount() { newPetCount(0); },
	init,
	destroy() {
		disconnectChanged?.();
		disconnectChanged = undefined;
		connected = false;
		recordsById.clear();
		visualsById.clear();
		hasInitialSnapshot = false;
		pets([]);
		petIds([]);
		equippedPetIds([]);
		inventoryPetIds([]);
	},
};
