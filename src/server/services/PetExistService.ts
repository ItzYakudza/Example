import { DataStoreService } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { PetRecord, PetVariant } from "shared/data/PlayerData";

const SHARD_COUNT = 16;
const CACHE_SECONDS = 10;
const FLUSH_INTERVAL_SECONDS = 60;
const STORE = DataStoreService.GetDataStore("GlobalPetExist_v1");

interface PetExistShard {
 Counts: Record<string, number>;
 Pets: Record<string, string>;
}
const cache = new Map<string, { Count: number; ExpiresAt: number }>();

interface PendingPetUpdate { Key: string; Active: boolean }
const pendingUpdates = new Map<string, PendingPetUpdate>();
let flushRunning = false;
const shardSnapshotReady = new Instance("BindableEvent");
let shardSnapshot: PetExistShard[] | undefined;
let shardSnapshotExpiresAt = 0;
let shardSnapshotRetryAt = 0;
let shardSnapshotLoading = false;
let shardRevision = 0;

function getShardSnapshot(): PetExistShard[] | undefined {
 while (true) {
  const now = os.clock();
  if (shardSnapshot && shardSnapshotExpiresAt > now) return shardSnapshot;
  if (shardSnapshotRetryAt > now) return undefined;

  if (shardSnapshotLoading) {
   shardSnapshotReady.Event.Wait();
   continue;
  }

  shardSnapshotLoading = true;
  const revision = shardRevision;
  const shards: PetExistShard[] = [];
  for (let index = 0; index < SHARD_COUNT; index++) shards.push({ Counts: {}, Pets: {} });

  let remaining = SHARD_COUNT;
  let failed = false;
  for (let index = 0; index < SHARD_COUNT; index++) {
   task.spawn(() => {
    const [ok, value] = pcall(() => STORE.GetAsync(shardName(index)));
    if (ok) {
     shards[index] = normalize(value);
    } else {
     failed = true;
     warn("[PetExistService] DataStore read failed for " + shardName(index) + ": " + tostring(value));
    }

    remaining--;
    if (remaining === 0) {
     if (!failed && revision === shardRevision) {
      shardSnapshot = shards;
      shardSnapshotExpiresAt = os.clock() + CACHE_SECONDS;
      shardSnapshotRetryAt = 0;
     } else {
      shardSnapshot = undefined;
      shardSnapshotExpiresAt = 0;
      // Avoid retry storms when DataStore is temporarily unavailable.
      shardSnapshotRetryAt = os.clock() + 1;
     }
     shardSnapshotLoading = false;
     shardSnapshotReady.Fire();
    }
   });
  }

  while (shardSnapshotLoading) shardSnapshotReady.Event.Wait();
  if (shardSnapshot && shardSnapshotExpiresAt > os.clock()) return shardSnapshot;
  return undefined;
 }
}

function variantKey(pet: Pick<PetRecord, "PetId" | "Variant" | "Shiny">): string {
 return pet.PetId + ":" + (pet.Shiny ? "Shiny" : "") + (pet.Variant ?? "Normal");
}
function shardIndex(id: string): number {
 let hash = 0;
 for (let i = 0; i < id.size(); i++) {
  const [byte] = id.byte(i + 1);
  hash = (hash * 31 + byte) % 2147483647;
 }
 return hash % SHARD_COUNT;
}
function shardName(index: number): string {
 return "Shard_" + string.format("%02d", index);
}
function normalize(value: unknown): PetExistShard {
 if (!typeIs(value, "table")) return { Counts: {}, Pets: {} };
 const raw = value as Partial<PetExistShard>;
 return {
  Counts: typeIs(raw.Counts, "table") ? raw.Counts : {},
  Pets: typeIs(raw.Pets, "table") ? raw.Pets : {},
 };
}

function invalidateSnapshot() {
	for (const [cacheKey] of cache) cache.delete(cacheKey);
	shardRevision++;
	shardSnapshot = undefined;
	shardSnapshotExpiresAt = 0;
	shardSnapshotRetryAt = 0;
}

/** Applies all queued pet changes with one DataStore request per affected shard. */
function flushPendingUpdates(): boolean {
	if (flushRunning || pendingUpdates.size() === 0) return true;
	flushRunning = true;

	const batches = new Map<number, Array<[string, PendingPetUpdate]>>();
	for (const [id, update] of pendingUpdates) {
		const index = shardIndex(id);
		let batch = batches.get(index);
		if (!batch) {
			batch = [];
			batches.set(index, batch);
		}
		batch.push([id, update]);
	}

	let allSucceeded = true;
	for (const [index, batch] of batches) {
		let succeeded = false;
		for (let attempt = 0; attempt < 3; attempt++) {
			const [ok, result] = pcall(() => STORE.UpdateAsync(shardName(index), current => {
				const data = normalize(current);
				for (const [id, update] of batch) {
					const previous = data.Pets[id];
					if (update.Active && previous === undefined) {
						data.Pets[id] = update.Key;
						data.Counts[update.Key] = (data.Counts[update.Key] ?? 0) + 1;
					} else if (update.Active && previous !== update.Key) {
						if (previous !== undefined) data.Counts[previous] = math.max(0, (data.Counts[previous] ?? 0) - 1);
						data.Counts[update.Key] = (data.Counts[update.Key] ?? 0) + 1;
						data.Pets[id] = update.Key;
					} else if (!update.Active && previous !== undefined) {
						data.Pets[id] = undefined as unknown as string;
						data.Counts[previous] = math.max(0, (data.Counts[previous] ?? 0) - 1);
					}
				}
				return $tuple(data);
			}));
			if (ok) {
				succeeded = true;
				break;
			}
			warn("[PetExistService] Batch update failed for " + shardName(index) + ": " + tostring(result));
			if (attempt < 2) task.wait(attempt + 1);
		}
		if (!succeeded) {
			allSucceeded = false;
			continue;
		}

		for (const [id, update] of batch) {
			// Do not remove a newer change queued while this batch was yielding.
			if (pendingUpdates.get(id) === update) pendingUpdates.delete(id);
		}
		invalidateSnapshot();
	}
	flushRunning = false;
	return allSucceeded;
}

export const PetExistService: ServiceModule & {
	register(pet: PetRecord): boolean;
	unregister(pet: PetRecord): boolean;
	getCount(petId: string, variant: PetVariant, shiny: boolean): number | undefined;
	update(id: string, key: string, active: boolean): boolean;
} = {
	Id: "PetExistService",
	Init() {
		Network.onServerInvoke("GetPetExist", (_player, petId, variant, shiny) => this.getCount(petId, variant, shiny));
		task.spawn(() => {
			while (true) {
				task.wait(FLUSH_INTERVAL_SECONDS);
				flushPendingUpdates();
			}
		});
	},
	register(pet) { return this.update(pet.Id, variantKey(pet), true); },
	unregister(pet) { return this.update(pet.Id, variantKey(pet), false); },
	update(id, key, active) {
		pendingUpdates.set(id, { Key: key, Active: active });
		return true;
	},
	getCount(petId, variant, shiny) {
		const key = petId + ":" + (shiny ? "Shiny" : "") + variant;
		const cached = cache.get(key);
		if (cached && cached.ExpiresAt > os.clock()) return cached.Count;
		const shards = getShardSnapshot();
		if (!shards) return undefined;

		let total = 0;
		for (const shard of shards) total += shard.Counts[key] ?? 0;
		cache.set(key, { Count: total, ExpiresAt: os.clock() + CACHE_SECONDS });
		return total;
	},
};
