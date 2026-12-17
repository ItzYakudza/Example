import { DataStoreService } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import type { PetRecord } from "shared/data/PetStacks";
import type { PetVariant } from "shared/config/Pets";
import { Connector } from "shared/Connector";
import { Signal } from "shared/utils/Signal";
import { Bootstrap } from "shared/Bootstrap";

const CACHE_SECONDS = 60;
const FLUSH_INTERVAL_SECONDS = 60;
const STORE = DataStoreService.GetDataStore("GlobalPetExist_v2");
const STORE_KEY = "AllPets";

type PetExistCategory = "Normal" | "Golden" | "Rainbow" | "Shiny" | "Shiny Rainbow" | "Shiny Golden";
type PetExistData = Record<string, Partial<Record<PetExistCategory, Record<string, boolean>>> | undefined>;

interface PendingPetUpdate {
	PetId: string;
	Category: PetExistCategory;
	Active: boolean;
}

const cache = new Map<string, { Count: number; ExpiresAt: number }>();
const pendingUpdates = new Map<string, PendingPetUpdate>();
let flushRunning = false;
const flushFinished = new Signal<[]>();
let snapshot: PetExistData | undefined;
let snapshotLoaded = false;
let snapshotLoading = false;
let lifecycle = new Connector();
let closeHandlerBound = false;

function getCategory(variant: PetVariant, shiny: boolean): PetExistCategory {
	if (shiny) {
		if (variant === "Gold") return "Shiny Golden";
		if (variant === "Rainbow") return "Shiny Rainbow";
		return "Shiny";
	}
	if (variant === "Gold") return "Golden";
	if (variant === "Rainbow") return "Rainbow";
	return "Normal";
}

function normalize(value: unknown): PetExistData {
	if (!typeIs(value, "table")) return {};
	const result: PetExistData = {};
	for (const [petId, rawCategories] of pairs(value as Record<string, unknown>)) {
		if (!typeIs(rawCategories, "table")) continue;
		const categories: Partial<Record<PetExistCategory, Record<string, boolean>>> = {};
		for (const [rawCategory, rawPets] of pairs(rawCategories as Record<string, unknown>)) {
			if (!typeIs(rawPets, "table")) continue;
			const category = rawCategory as PetExistCategory;
			const pets: Record<string, boolean> = {};
			for (const [id, active] of pairs(rawPets as Record<string, unknown>)) {
				if (active === true) pets[id] = true;
			}
			categories[category] = pets;
		}
		result[petId] = categories;
	}
	return result;
}

function getSnapshot(): PetExistData | undefined {
	return snapshot;
}

function removePet(data: PetExistData, id: string) {
	for (const [petId, categories] of pairs(data)) {
		for (const [category, pets] of pairs(categories)) {
			if (pets && pets[id] === true) {
				pets[id] = undefined as unknown as boolean;
				if (next(pets)[0] === undefined) categories[category] = undefined;
			}
		}
		if (next(categories)[0] === undefined) data[petId] = undefined;
	}
}

function applyUpdates(data: PetExistData, updates: Array<[string, PendingPetUpdate]>) {
	for (const [id, update] of updates) {
		removePet(data, id);
		if (update.Active) {
			let categories = data[update.PetId];
			if (!categories) {
				categories = {};
				data[update.PetId] = categories;
			}
			let pets = categories[update.Category];
			if (!pets) {
				pets = {};
				categories[update.Category] = pets;
			}
			pets[id] = true;
		}
	}
}

function flushPendingUpdates(): boolean {
	if (!snapshotLoaded || flushRunning) return false;

	const batch: Array<[string, PendingPetUpdate]> = [];
	for (const entry of pendingUpdates) batch.push(entry);
	if (batch.size() === 0) return true;

	flushRunning = true;
	let succeeded = false;
	for (let attempt = 0; attempt < 3; attempt++) {
		const [ok, result] = pcall(() => STORE.UpdateAsync(STORE_KEY, current => {
			const data = normalize(current);
			applyUpdates(data, batch);
			return $tuple(data);
		}));
		if (ok) {
			snapshot = normalize(result);
			succeeded = true;
			break;
		}
		warn("[PetExistService] Global batch update failed: " + tostring(result));
		if (attempt < 2) task.wait(attempt + 1);
	}

	if (succeeded) {
		for (const [id, update] of batch) {
			// Keep any newer operation queued while UpdateAsync was yielding.
			if (pendingUpdates.get(id) === update) pendingUpdates.delete(id);
		}
		cache.clear();
	}
	flushRunning = false;
	flushFinished.fire();
	return succeeded;
}

function loadSnapshot(): boolean {
	if (snapshotLoaded || snapshotLoading) return snapshotLoaded;
	snapshotLoading = true;
	let loaded = false;
	for (let attempt = 0; attempt < 3; attempt++) {
		const [ok, result] = pcall(() => STORE.GetAsync(STORE_KEY));
		if (ok) {
			snapshot = normalize(result);
			// Apply changes observed while the initial read was yielding so early
			// requests already see this server's current inventory registrations.
			const queued: Array<[string, PendingPetUpdate]> = [];
			for (const entry of pendingUpdates) queued.push(entry);
			applyUpdates(snapshot, queued);
			snapshotLoaded = true;
			loaded = true;
			break;
		}
		warn("[PetExistService] Initial snapshot load failed: " + tostring(result));
		if (attempt < 2) task.wait(attempt + 2);
	}
	snapshotLoading = false;
	if (loaded) flushPendingUpdates();
	return loaded;
}

export const PetExistService: ServiceModule & {
	register(pet: PetRecord): boolean;
	unregister(pet: PetRecord): boolean;
	getCount(petId: string, variant: PetVariant, shiny: boolean): number | undefined;
	update(id: string, petId: string, variant: PetVariant, shiny: boolean, active: boolean): boolean;
} = {
	Id: "PetExistService",
	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		Network.onServerInvoke("GetPetExist", (_player, petId, variant, shiny) => this.getCount(petId, variant, shiny));
		lifecycle.spawn(() => {
			while (!snapshotLoaded && lifecycle.isConnected()) {
				loadSnapshot();
				if (!snapshotLoaded) task.wait(30);
			}
		});
		lifecycle.every(FLUSH_INTERVAL_SECONDS, () => flushPendingUpdates());

		lifecycle.add(Bootstrap.onShutdown.connect(() => {
			while (flushRunning) flushFinished.Wait(undefined, undefined, () => flushRunning);
			flushPendingUpdates();
		}));
	},

	Destroy() {
		lifecycle.dispose();
		lifecycle = new Connector();
	},
	register(pet) { return this.update(pet.Id, pet.PetId, pet.Variant ?? "Normal", pet.Shiny === true, true); },
	unregister(pet) { return this.update(pet.Id, pet.PetId, pet.Variant ?? "Normal", pet.Shiny === true, false); },
	update(id, petId, variant, shiny, active) {
		pendingUpdates.set(id, { PetId: petId, Category: getCategory(variant, shiny), Active: active });
		return true;
	},
	getCount(petId, variant, shiny) {
		const category = getCategory(variant, shiny);
		const key = petId + ":" + category;
		const cached = cache.get(key);
		if (cached && cached.ExpiresAt > os.clock()) return cached.Count;
		const data = getSnapshot();
		if (!snapshotLoaded || !data) return undefined;

		const pets = data[petId]?.[category];
		let total = 0;
		if (pets) for (const [id] of pairs(pets)) total++;
		cache.set(key, { Count: total, ExpiresAt: os.clock() + CACHE_SECONDS });
		return total;
	},
};
