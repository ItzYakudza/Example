import { HttpService, Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import { PlayerDataService } from "./PlayerDataService";
import { PetExistService } from "./PetExistService";
import { equippedPetLimit, petInventoryLimit, bestPetIds, getPet, getPetMultiplier, rarityRank, type PetVariant } from "shared/config/Pets";
import { ARENA, canFuse } from "shared/config/Arena";
import { levelPrice } from "shared/config/Economy";
import type { PetStack, PlayerData } from "shared/data/PlayerData";
import type { PetRecord } from "shared/data/PetStacks";
import { flattenPetStacks, groupPetRecords, petStackId } from "shared/data/PetStacks";
import type { PetVisualSnapshot } from "shared/network/Events";
import { getUpgradeLevel } from "shared/config/Upgrades";

function copyInventory(pets: PetStack[]): PetRecord[] {
	return flattenPetStacks(pets);
}

function saveInventory(player: Player, records: PetRecord[]): boolean {
	const data = PlayerDataService.getData(player);
	if (!data) return false;
	const previous = new Map<string, PetStack>();
	for (const stack of data.Pets) previous.set(stack.Id, stack);
	const updatedStacks = groupPetRecords(records);
	// Retain unchanged instance arrays so DataArrayPatch sends only touched stacks.
	for (const stack of updatedStacks) {
		const old = previous.get(stack.Id);
		if (!old || old.Instances.size() !== stack.Instances.size()) continue;
		if (old.Instances.every((pet, index) => {
			const other = stack.Instances[index];
			return pet.Id === other.Id && pet.Level === other.Level && pet.Equipped === other.Equipped && pet.EquippedAt === other.EquippedAt;
		})) stack.Instances = old.Instances;
	}
	return PlayerDataService.set(player, ["Pets"], updatedStacks);
}

function notice(player: Player, message: string) {
	Network.fireClient("PetNotice", player, message);
}

function newPet(id: string, variant: PetVariant, shiny: boolean): PetRecord {
	return {
		Id: HttpService.GenerateGUID(false), PetId: id, AcquiredAt: os.time(), Level: 1,
		Equipped: false, Variant: variant, Shiny: shiny, Locked: false,
	};
}

function discover(player: Player, data: PlayerData, pet: PetRecord) {
	const key = petStackId(pet);
	if (!data.Collection[key]) PlayerDataService.set(player, ["Collection", key], true);
}

function addToTeam(data: PlayerData, inventory: PetRecord[], pet: PetRecord) {
	const limit = equippedPetLimit(getUpgradeLevel(data, "EquipPets"), data.GamePasses);
	const team = inventory.filter(other => other.Equipped);
	let order = 0;
	let weakest = team[0];
	for (const other of team) {
		order = math.max(order, other.EquippedAt ?? 0);
		if (getPetMultiplier(other) < getPetMultiplier(weakest)) weakest = other;
	}
	if (team.size() >= limit) {
		if (getPetMultiplier(pet) <= getPetMultiplier(weakest)) return;
		pet.EquippedAt = weakest.EquippedAt;
		weakest.Equipped = false;
		weakest.EquippedAt = undefined;
	} else pet.EquippedAt = order + 1;
	pet.Equipped = true;
}

function levelPet(player: Player, id: string, count: 1 | 5) {
	const data = PlayerDataService.getData(player);
	if (!data || (count !== 1 && count !== 5)) return;
	const pets = copyInventory(data.Pets);
	const pet = pets.find(item => item.Id === id && item.Equipped);
	if (!pet) return;
	const level = pet.Level ?? 1;
	if (level + count > ARENA.MaxLevel) return;
	const cost = levelPrice(level, count);
	if (data.Shards < cost) return;
	pet.Level = level + count;
	if (saveInventory(player, pets)) PlayerDataService.incrementMany(player, [[["Shards"], -cost], [["Levels"], count]]);
}

function fuse(player: Player, stackId: string) {
	const data = PlayerDataService.getData(player);
	if (!data) return;
	const inventory = copyInventory(data.Pets);
	const used = inventory.filter(pet => petStackId(pet) === stackId && canFuse(pet)).filter((_, i) => i < ARENA.FuseCount);
	if (used.size() !== ARENA.FuseCount) {
		notice(player, `Fusion needs ${ARENA.FuseCount} spare, unlocked level 1 normals.`);
		return;
	}
	const kept = inventory.filter(pet => !used.includes(pet));
	const result = newPet(used[0].PetId, "Gold", false);
	addToTeam(data, kept, result);
	kept.push(result);
	if (!saveInventory(player, kept)) return;
	for (const pet of used) PetExistService.unregister(pet);
	PetExistService.register(result);
	discover(player, data, result);
	notice(player, "Fused a Golden " + (getPet(result.PetId)?.Name ?? result.PetId) + "!");
}

function getVisualSnapshot(player: Player): PetVisualSnapshot {
	const data = PlayerDataService.getData(player);
	const pets: PetRecord[] = [];
	if (!data) return { UserId: player.UserId, Username: player.Name, Pets: pets };
	const equippedLimit = equippedPetLimit(getUpgradeLevel(data, "EquipPets"), data.GamePasses);
	for (const pet of flattenPetStacks(data.Pets)) {
		if (pet.Equipped && pets.size() < equippedLimit) pets.push(pet);
	}
	pets.sort((a, b) => (a.EquippedAt ?? 0) < (b.EquippedAt ?? 0));
	return { UserId: player.UserId, Username: player.Name, Pets: pets };
}

function sameEquippedPets(before: PetStack[] | undefined, after: PetStack[] | undefined): boolean {
	const left = flattenPetStacks(before).filter(pet => pet.Equipped);
	const right = flattenPetStacks(after).filter(pet => pet.Equipped);
	const compareOrder = (a: PetRecord, b: PetRecord) => {
		const leftOrder = a.EquippedAt ?? 0;
		const rightOrder = b.EquippedAt ?? 0;
		if (leftOrder !== rightOrder) return leftOrder < rightOrder;
		return a.Id < b.Id;
	};
	left.sort(compareOrder);
	right.sort(compareOrder);
	if (left.size() !== right.size()) return false;
	for (let index = 0; index < left.size(); index++) {
		const a = left[index];
		const b = right[index];
		if (
			a.Id !== b.Id ||
			a.PetId !== b.PetId ||
			a.AcquiredAt !== b.AcquiredAt ||
			a.EquippedAt !== b.EquippedAt ||
			a.Variant !== b.Variant ||
			a.Shiny !== b.Shiny ||
			a.Locked !== b.Locked
		) return false;
	}
	return true;
}

const dirtyPlayers = new Set<Player>();
let lifecycle = new Connector();

/** Coalesces any number of Pets writes in a frame into one broadcast. */
function markVisualsDirty(player: Player) {
	if (dirtyPlayers.has(player)) return;
	dirtyPlayers.add(player);
	const scope = lifecycle;
	scope.delay(0, () => {
		dirtyPlayers.delete(player);
		if (!scope.isConnected() || !player.IsDescendantOf(Players)) return;
		const snapshot = getVisualSnapshot(player);
		Network.fireAllClients("PetVisualsUpdate", snapshot.UserId, snapshot.Username, snapshot.Pets);
	});
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------
export const PetService: ServiceModule & {
	grantRoll(player: Player, rolls: PetRecord[]): number;
	setEquipped(player: Player, instanceId: string, equipped: boolean): void;
	setLocked(player: Player, instanceId: string, locked: boolean): void;
	setStackLocked(player: Player, stackId: string, locked: boolean): void;
	deletePets(player: Player, instanceIds: string[]): void;
	deleteUnequippedPets(player: Player): void;
	equipBest(player: Player): void;
	unequipAll(player: Player): void;
} = {
	Id: "PetService",
	DependsOn: ["PlayerDataService", "PetExistService"],

	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		Network.onServer("LevelPet", levelPet);
		Network.onServer("FusePets", fuse);
		Network.onServer("SetPetEquipped", (player, id, equipped) => this.setEquipped(player, id, equipped));
		Network.onServer("SetPetLocked", (player, id, locked) => this.setLocked(player, id, locked));
		Network.onServer("SetPetStackLocked", (player, id, locked) => this.setStackLocked(player, id, locked));
		Network.onServer("DeletePets", (player, ids) => this.deletePets(player, ids));
		Network.onServer("DeleteUnequippedPets", player => this.deleteUnequippedPets(player));
		Network.onServer("EquipBestPets", player => this.equipBest(player));
		Network.onServer("UnequipAllPets", player => this.unequipAll(player));
		Network.onServerInvoke("RequestPetVisuals", () => {
			const snapshots: PetVisualSnapshot[] = [];
			for (const player of Players.GetPlayers()) snapshots.push(getVisualSnapshot(player));
			return snapshots;
		});

		// Every writer (rolling, equipping, admin tools, future systems) refreshes followers through one path.
		lifecycle.add(PlayerDataService.onChanged.connect((player, action) => {
			if (action.Path[0] !== "Pets") return;
			if (sameEquippedPets(action.OldValue as PetStack[] | undefined, action.Value as PetStack[] | undefined)) return;
			markVisualsDirty(player);
		}));
	},

	Destroy() {
		lifecycle.dispose();
		lifecycle = new Connector();
		dirtyPlayers.clear();
	},

	PlayerAdded(player: Player) {
		const data = PlayerDataService.getData(player);
		if (!data) return;
		if (data.Pets.size() === 0) {
			const starter = newPet("Bunny", "Normal", false);
			starter.Equipped = true;
			starter.EquippedAt = 1;
			if (saveInventory(player, [starter])) {
				PetExistService.register(starter);
				discover(player, data, starter);
			}
		} else if (!data.Pets.some(stack => stack.Instances.some(pet => pet.Equipped))) this.equipBest(player);
		markVisualsDirty(player);
	},

	PlayerRemoving(player: Player) {
		dirtyPlayers.delete(player);
		Network.fireAllClients("PetVisualsUpdate", player.UserId, player.Name, []);
	},

	grantRoll(player, rolls) {
		const data = PlayerDataService.getData(player);
		if (!data) return 0;
		const inventory = copyInventory(data.Pets);
		const limit = petInventoryLimit(getUpgradeLevel(data, "PetStorage"));
		if (inventory.size() + rolls.size() > limit) return 0;
		const filter = data.Settings.KeepRarity;
		const kept: PetRecord[] = [];
		for (const pet of rolls) {
			const rarity = getPet(pet.PetId)?.Rarity;
			if (!rarity) continue;
			discover(player, data, pet);
			if (data.Rolls > 0 && filter !== "All" && pet.Variant === "Normal" && !pet.Shiny && rarityRank(rarity) < rarityRank(filter)) continue;
			addToTeam(data, inventory, pet);
			inventory.push(pet);
			kept.push(pet);
		}
		if (kept.size() > 0 && !saveInventory(player, inventory)) return 0;
		for (const pet of kept) PetExistService.register(pet);
		return kept.size();
	},

	setEquipped(player, instanceId, equipped) {
		const data = PlayerDataService.getData(player);
		if (!data) return;
		const inventory = copyInventory(data.Pets);
		let equippedCount = 0;
		let target: PetRecord | undefined;
		for (const pet of inventory) {
			if (pet.Equipped) equippedCount++;
			if (pet.Id === instanceId) target = pet;
		}
		if (!target || target.Equipped === equipped) return;
		const equippedLimit = equippedPetLimit(getUpgradeLevel(data, "EquipPets"), data.GamePasses);
		if (equipped && equippedCount >= equippedLimit) {
			notice(player, "Your team is full (" + equippedLimit + "/" + equippedLimit + "). Unequip a pet first.");
			return;
		}
		target.Equipped = equipped;
		if (equipped) {
			let nextOrder = 0;
			for (const pet of inventory) nextOrder = math.max(nextOrder, pet.EquippedAt ?? 0);
			target.EquippedAt = nextOrder + 1;
		} else target.EquippedAt = undefined;
		saveInventory(player, inventory);
	},

	setLocked(player, instanceId, locked) {
		const data = PlayerDataService.getData(player);
		if (!data) return;
		const pet = flattenPetStacks(data.Pets).find(record => record.Id === instanceId);
		if (pet) this.setStackLocked(player, petStackId(pet), locked);
	},

	setStackLocked(player, stackId, locked) {
		const data = PlayerDataService.getData(player);
		if (!data) return;
		const stacks: PetStack[] = [];
		let changed = false;
		for (const stack of data.Pets ?? []) {
			if (stack.Id === stackId && stack.Locked !== locked) {
				stacks.push({ ...stack, Locked: locked });
				changed = true;
			} else stacks.push(stack);
		}
		if (changed) PlayerDataService.set(player, ["Pets"], stacks);
	},
	deletePets(player, instanceIds) {
		const data = PlayerDataService.getData(player);
		if (!data) return;
		const selected = new Set<string>();
		for (const id of instanceIds) selected.add(id);

		const kept: PetRecord[] = [];
		const removedPets: PetRecord[] = [];
		let removed = 0;
		let protectedCount = 0;
		for (const pet of copyInventory(data.Pets)) {
			if (!selected.has(pet.Id)) kept.push(pet);
			else if (pet.Locked || pet.Equipped) {
				protectedCount++;
				kept.push(pet);
			} else {
				removed++;
				removedPets.push(pet);
			}
		}

		if (removed > 0 && !saveInventory(player, kept)) return;
		for (const pet of removedPets) {
			if (!PetExistService.unregister(pet)) warn("[PetService] Pet Exist removal pending for " + pet.Id);
		}
		if (removed === 0 && protectedCount === 0) return;
		let message = removed > 0 ? "Deleted " + removed + (removed === 1 ? " pet." : " pets.") : "Nothing deleted.";
		if (protectedCount > 0) message += " " + protectedCount + " locked or equipped " + (protectedCount === 1 ? "pet was" : "pets were") + " kept.";
		notice(player, message);
	},

	deleteUnequippedPets(player) {
		const data = PlayerDataService.getData(player);
		if (!data) return;

		const kept: PetRecord[] = [];
		const removedPets: PetRecord[] = [];
		let removed = 0;
		let locked = 0;
		for (const pet of copyInventory(data.Pets)) {
			if (pet.Equipped || pet.Locked) {
				kept.push(pet);
				if (pet.Locked && !pet.Equipped) locked++;
			} else {
				removed++;
				removedPets.push(pet);
			}
		}

		if (removed > 0 && !saveInventory(player, kept)) return;
		for (const pet of removedPets) {
			if (!PetExistService.unregister(pet)) warn("[PetService] Pet Exist removal pending for " + pet.Id);
		}
		let message = removed > 0
			? "Deleted " + removed + (removed === 1 ? " unequipped pet." : " unequipped pets.")
			: "No removable unequipped pets.";
		if (locked > 0) message += " " + locked + (locked === 1 ? " locked pet was" : " locked pets were") + " kept.";
		notice(player, message);
	},

	equipBest(player) {
		const data = PlayerDataService.getData(player);
		if (!data) return;
		const inventory = copyInventory(data.Pets);
		const best = new Set<string>();
		for (const id of bestPetIds(inventory, equippedPetLimit(getUpgradeLevel(data, "EquipPets"), data.GamePasses))) best.add(id);

		let changed = false;
		let order = 0;
		for (const pet of inventory) {
			const shouldEquip = best.has(pet.Id);
			if (pet.Equipped !== shouldEquip) {
				pet.Equipped = shouldEquip;
				changed = true;
			}
			const equippedAt = shouldEquip ? ++order : undefined;
			if (pet.EquippedAt !== equippedAt) {
				pet.EquippedAt = equippedAt;
				changed = true;
			}
		}
		// The inventory order is left untouched, so the player's grid does not reshuffle.
		if (changed) saveInventory(player, inventory);
	},

	unequipAll(player) {
		const data = PlayerDataService.getData(player);
		if (!data) return;
		const inventory = copyInventory(data.Pets);
		let changed = false;
		for (const pet of inventory) {
			if (pet.Equipped) {
				pet.Equipped = false;
				changed = true;
			}
		}
		if (changed) saveInventory(player, inventory);
	},
};
