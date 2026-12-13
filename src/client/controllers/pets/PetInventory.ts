import { source } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PetRecord, PlayerData } from "shared/data/PlayerData";
import { DataArrayPatch } from "shared/network/Actions";
import { getUpgradeLevel } from "shared/config/Upgrades";
import { BASE_EQUIPPED_PETS, BASE_PET_INVENTORY, equippedPetLimit, petInventoryLimit } from "shared/config/Pets";

export interface PetVisualData {
	PetId: string;
	Variant: PetRecord["Variant"];
	Shiny: boolean;
}

type PetRecordSource = ReturnType<typeof source<PetRecord>>;
type PetVisualSource = ReturnType<typeof source<PetVisualData>>;
type StringListSource = ReturnType<typeof source<string[]>>;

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
const equippedLimit = source(BASE_EQUIPPED_PETS);
const storageLimit = source(BASE_PET_INVENTORY);

const recordsById = new Map<string, PetRecordSource>();
const visualsById = new Map<string, PetVisualSource>();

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

function setIds(target: StringListSource, next: string[]) {
	const current = target();
	if (current.size() === next.size() && current.every((id, index) => id === next[index])) return;
	target(next);
}

/** Incrementally reconcile the authoritative array received through DataUpdate. */
function syncPets(nextPets: PetRecord[]) {
	const nextIds: string[] = [];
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
			if (!sameRecord(previous, record)) existingRecord(record);

			const nextVisual = visualData(record);
			const existingVisual = visualsById.get(record.Id);
			if (existingVisual && !sameVisual(existingVisual(), nextVisual)) existingVisual(nextVisual);
		} else {
			recordsById.set(record.Id, source(record));
			visualsById.set(record.Id, source(visualData(record)));
		}
	}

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

function applyPetPatch(data: PlayerData, _patch: DataArrayPatch) {
	// PlayerDataController has already patched data.Pets in place. Reconcile by Id so existing
	// per-pet sources (and therefore the existing card instances) survive this update.
	syncPets(data.Pets ?? []);
}

function applyAll(data: PlayerData) {
	syncPets(data.Pets ?? []);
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
		else if (action.Type === "ArrayPatch" && action.Path[0] === "Pets") applyPetPatch(data, action);
		else if (action.Path[0] === "Pets") syncPets(data.Pets ?? []);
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

export const PetInventory = {
	pets, petIds, equippedPetIds, inventoryPetIds, clicks, eggLevel, equippedLimit, storageLimit,
	getPet, getPetVisual, init,
};
