import { DataStoreService } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { PetRecord, PetVariant } from "shared/data/PlayerData";

const SHARD_COUNT = 16;
const CACHE_SECONDS = 10;
const STORE = DataStoreService.GetDataStore("GlobalPetExist_v1");

interface PetExistShard {
 Counts: Record<string, number>;
 Pets: Record<string, string>;
}
const cache = new Map<string, { Count: number; ExpiresAt: number }>();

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

export const PetExistService: ServiceModule & {
 register(pet: PetRecord): boolean;
 unregister(pet: PetRecord): boolean;
 getCount(petId: string, variant: PetVariant, shiny: boolean): number | undefined;
 update(id: string, key: string, active: boolean): boolean;
} = {
 Id: "PetExistService",
 Init() {
  Network.onServerInvoke("GetPetExist", (_player, petId, variant, shiny) => this.getCount(petId, variant, shiny));
 },
 register(pet) { return this.update(pet.Id, variantKey(pet), true); },
 unregister(pet) { return this.update(pet.Id, variantKey(pet), false); },
 update(id, key, active) {
  const storageKey = shardName(shardIndex(id));
  for (let attempt = 0; attempt < 3; attempt++) {
   const [ok, result] = pcall(() => STORE.UpdateAsync(storageKey, current => {
    const data = normalize(current);
    const previous = data.Pets[id];
    if (active && previous === undefined) {
     data.Pets[id] = key;
     data.Counts[key] = (data.Counts[key] ?? 0) + 1;
    } else if (active && previous !== key) {
     data.Counts[previous] = math.max(0, (data.Counts[previous] ?? 0) - 1);
     data.Counts[key] = (data.Counts[key] ?? 0) + 1;
     data.Pets[id] = key;
    } else if (!active && previous !== undefined) {
     data.Pets[id] = undefined as unknown as string;
     data.Counts[previous] = math.max(0, (data.Counts[previous] ?? 0) - 1);
    }
    return $tuple(data);
   }));
   if (ok) {
    for (const [cacheKey] of cache) cache.delete(cacheKey);
    return true;
   }
   warn("[PetExistService] DataStore update failed for " + id + ": " + tostring(result));
   if (attempt < 2) task.wait(attempt + 1);
  }
  return false;
 },
 getCount(petId, variant, shiny) {
  const key = petId + ":" + (shiny ? "Shiny" : "") + variant;
  const cached = cache.get(key);
  if (cached && cached.ExpiresAt > os.clock()) return cached.Count;
  let total = 0;
  for (let index = 0; index < SHARD_COUNT; index++) {
   const [ok, value] = pcall(() => STORE.GetAsync(shardName(index)));
   if (!ok) {
    warn("[PetExistService] DataStore read failed: " + tostring(value));
    return undefined;
   }
   total += normalize(value).Counts[key] ?? 0;
  }
  cache.set(key, { Count: total, ExpiresAt: os.clock() + CACHE_SECONDS });
  return total;
 },
};
