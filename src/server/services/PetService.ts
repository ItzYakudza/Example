import { HttpService, Players, Workspace } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import { PlayerDataService } from "./PlayerDataService";
import { PetExistService } from "./PetExistService";
import {
	EGGS, EggDefinition, EGG_ID_ATTRIBUTE, EGG_INTERACTION_DISTANCE, EGG_WORLD_LAYOUT,
	equippedPetLimit, petInventoryLimit, PET_EGGS_FOLDER, bestPetIds, eggPartName, getEgg, getPet, rarityRank,
	rollPet, rollShiny, rollVariant,
} from "shared/config/Pets";
import type { PlayerData, PetStack } from "shared/data/PlayerData";
import type { PetRecord } from "shared/data/PetStacks";
import type { KeepRarity } from "shared/config/Settings";
import { flattenPetStacks, groupPetRecords, petStackId, petStackCount } from "shared/data/PetStacks";
import { PetVisualSnapshot } from "shared/network/Events";
import { getGemShopOffer, getGemShopEgg } from "shared/config/GemShop";
import { canHatch, eggOpenAmount, hatchCount, isHatchChoice } from "shared/config/EggOpening";
import { getUpgradeLevel } from "shared/config/Upgrades";
import { addEggDecor } from "shared/utils/EggBuilder";

// ---------------------------------------------------------------------------
// World eggs
// ---------------------------------------------------------------------------
function getEggPart(id: string): BasePart | undefined {
	const part = Workspace.FindFirstChild(PET_EGGS_FOLDER)?.FindFirstChild(eggPartName(id));
	return part?.IsA("BasePart") ? part : undefined;
}

function isNearEgg(player: Player, eggId: string): boolean {
	const part = getEggPart(eggId);
	const root = player.Character?.FindFirstChild("HumanoidRootPart");
	return (
		part !== undefined &&
		root !== undefined &&
		root.IsA("BasePart") &&
		root.Position.sub(part.Position).Magnitude <= EGG_INTERACTION_DISTANCE
	);
}

/** Creates missing egg parts and tags every egg part (including designer-made ones) with its egg id. */
function createEggs() {
	let folder = Workspace.FindFirstChild(PET_EGGS_FOLDER) as Folder | undefined;
	if (!folder) {
		folder = new Instance("Folder");
		folder.Name = PET_EGGS_FOLDER;
		folder.Parent = Workspace;
	}
	const spawn = Workspace.FindFirstChildWhichIsA("SpawnLocation", true) as SpawnLocation | undefined;
	const origin = spawn?.Position ?? Vector3.zero;

	for (let i = 0; i < EGGS.size(); i++) {
		const definition = EGGS[i];
		const existing = folder.FindFirstChild(eggPartName(definition.Id));
		if (existing && existing.IsA("BasePart")) {
			existing.SetAttribute(EGG_ID_ATTRIBUTE, definition.Id);
			continue;
		}
		const centeredIndex = i - (EGGS.size() - 1) / 2;
		const part = new Instance("Part");
		part.Name = eggPartName(definition.Id);
		part.Shape = Enum.PartType.Ball;
		part.Size = EGG_WORLD_LAYOUT.Size;
		part.Position = new Vector3(
			origin.X + centeredIndex * EGG_WORLD_LAYOUT.HorizontalSpacing,
			origin.Y + EGG_WORLD_LAYOUT.HeightOffset,
			origin.Z + EGG_WORLD_LAYOUT.ForwardOffset,
		);
		part.Anchored = true;
		part.CanCollide = true;
		part.SetAttribute(EGG_ID_ATTRIBUTE, definition.Id);
		// Position is set above, so the decoration is placed relative to the final egg location.
		addEggDecor(part, definition, part, "Full");
		part.Parent = folder;
	}
}

// ---------------------------------------------------------------------------
// Inventory helpers
// ---------------------------------------------------------------------------
function copyRecord(pet: PetRecord): PetRecord {
	return {
		Id: pet.Id,
		PetId: pet.PetId,
		AcquiredAt: pet.AcquiredAt,
		Equipped: pet.Equipped === true,
		EquippedAt: pet.EquippedAt,
		Variant: pet.Variant ?? "Normal",
		Shiny: pet.Shiny === true,
		Locked: pet.Locked === true,
	};
}

function copyInventory(pets: PetStack[] | undefined): PetRecord[] {
	return flattenPetStacks(pets).map(pet => copyRecord(pet));
}

function saveInventory(player: Player, records: PetRecord[]): boolean {
	return PlayerDataService.set(player, ["Pets"], groupPetRecords(records));
}
function rollRecord(egg: EggDefinition): PetRecord {
	return {
		Id: HttpService.GenerateGUID(false),
		PetId: rollPet(egg).Id,
		AcquiredAt: os.time(),
		Equipped: false,
		Variant: egg.GuaranteedVariants
			? egg.GuaranteedVariants[math.random(0, egg.GuaranteedVariants.size() - 1)]
			: rollVariant(),
		Shiny: egg.GuaranteedShiny ?? rollShiny(),
		Locked: false,
	};
}

function describe(record: PetRecord): string {
	const name = getPet(record.PetId)?.Name ?? record.PetId;
	return (record.Variant !== "Normal" ? record.Variant + " " : "") + (record.Shiny ? "Shiny " : "") + name;
}

function notice(player: Player, message: string) {
	Network.fireClient("PetNotice", player, message);
}

/**
 * Rolls `count` pets from `egg` and stores them. The inventory write happens before the caller charges anything,
 * so a missing profile can never cost the player currency without a pet.
 */
function addRolledPets(
	player: Player,
	data: PlayerData,
	egg: EggDefinition,
	count: number,
	keepRarity: KeepRarity = "All",
): { Rolled: PetRecord[]; Kept: PetRecord[] } | undefined {
	const inventory = copyInventory(data.Pets);
	const rolled: PetRecord[] = [];
	const kept: PetRecord[] = [];
	for (let i = 0; i < count; i++) {
		const record = rollRecord(egg);
		rolled.push(record);
		const rarity = getPet(record.PetId)?.Rarity;
		if (keepRarity !== "All" && (!rarity || rarityRank(rarity) < rarityRank(keepRarity))) continue;
		inventory.push(record);
		kept.push(record);
	}
	if (!saveInventory(player, inventory)) return undefined;
	for (const pet of kept) {
		if (!PetExistService.register(pet)) warn("[PetService] Pet Exist registration pending for " + pet.Id);
	}
	return { Rolled: rolled, Kept: kept };
}

// ---------------------------------------------------------------------------
// Visual replication
// ---------------------------------------------------------------------------
function getVisualSnapshot(player: Player): PetVisualSnapshot {
	const data = PlayerDataService.getData(player);
	const pets: PetRecord[] = [];
	if (!data) return { UserId: player.UserId, Username: player.Name, Pets: pets };
	const equippedLimit = equippedPetLimit(getUpgradeLevel(data, "EquipPets"));
	for (const pet of flattenPetStacks(data.Pets)) {
		if (pet.Equipped && pets.size() < equippedLimit) pets.push(copyRecord(pet));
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
function sendHatchResult(player: Player, success: boolean, message: string, eggId: string, requestToken: number, pets: PetRecord[] = []) {
	Network.fireClient("PetHatchResult", player, success, message, pets, eggId, requestToken);
}

export const PetService: ServiceModule & {
	/** `choice` is the hatch button (1..HATCH_BUTTON_COUNT); the server decides how many eggs that means. */
	hatch(player: Player, eggId: string, choice: number, requestToken: number): void;
	buyGemEgg(player: Player, offerId: string): void;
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
		createEggs();
		Network.onServer("HatchPets", (player, eggId, choice, requestToken) => this.hatch(player, eggId, choice, requestToken));
		Network.onServer("BuyGemEgg", (player, offerId) => this.buyGemEgg(player, offerId));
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

		// Every writer (hatching, equipping, admin tools, future systems) refreshes followers through one path.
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
		markVisualsDirty(player);
	},

	PlayerRemoving(player: Player) {
		dirtyPlayers.delete(player);
		Network.fireAllClients("PetVisualsUpdate", player.UserId, player.Name, []);
	},

	hatch(player, eggId, choice, requestToken) {
		const data = PlayerDataService.getData(player);
		const egg = getEgg(eggId);
		if (!data || !egg || !isHatchChoice(choice)) {
			sendHatchResult(player, false, "This egg is unavailable.", eggId, requestToken);
			return;
		}
		if (!isNearEgg(player, eggId)) {
			sendHatchResult(player, false, "Move closer to the egg.", eggId, requestToken);
			return;
		}

		// The client only names a button. How many eggs it means is decided here from the player's own data.
		const maxOpen = eggOpenAmount(getUpgradeLevel(data, "EggOpenAmount"));
		const freeSlots = petInventoryLimit(getUpgradeLevel(data, "PetStorage")) - petStackCount(data.Pets);
		const count = hatchCount(choice, maxOpen, freeSlots, data.Clicks, egg.Price);
		if (count > freeSlots || freeSlots <= 0) {
			sendHatchResult(player, false, "Pet inventory is full.", eggId, requestToken);
			return;
		}
		const cost = egg.Price * count;
		if (!canHatch(count, maxOpen, freeSlots, data.Clicks, egg.Price)) {
			sendHatchResult(player, false, "Not enough clicks. Need " + cost + ".", eggId, requestToken);
			return;
		}

		const keepRarity = data.Settings?.KeepRarity ?? "All";
		const added = addRolledPets(player, data, egg, count, keepRarity);
		if (!added) {
			sendHatchResult(player, false, "Purchase failed. Try again.", eggId, requestToken);
			return;
		}
		PlayerDataService.decrement(player, ["Clicks"], cost);
		PlayerDataService.increment(player, ["OpenedEggs"], count);
		const resultMessage = added.Kept.size() === 0
			? "No pets matched Keep Rarity. Lower the filter or select All."
			: count === 1 && added.Kept.size() === 1
				? "You got " + describe(added.Kept[0]) + "!"
				: "Kept " + added.Kept.size() + " of " + count + " pets.";
		// Send every rolled pet for the reveal; only Kept pets were written to inventory.
		sendHatchResult(player, true, resultMessage, eggId, requestToken, added.Rolled);
	},

	buyGemEgg(player, offerId) {
		const data = PlayerDataService.getData(player);
		const offer = getGemShopOffer(offerId);
		const egg = offer ? getGemShopEgg(offer) : undefined;
		if (!data || !offer || !egg) {
			Network.fireClient("ShopPurchaseResult", player, false, "This offer is unavailable.");
			return;
		}
		if (petStackCount(data.Pets) >= petInventoryLimit(getUpgradeLevel(data, "PetStorage"))) {
			Network.fireClient("ShopPurchaseResult", player, false, "Pet inventory is full.");
			return;
		}
		if (data.Gems < offer.Price) {
			Network.fireClient("ShopPurchaseResult", player, false, "Not enough gems.");
			return;
		}

		const keepRarity = data.Settings?.KeepRarity ?? "All";
		const added = addRolledPets(player, data, egg, 1, keepRarity);
		if (!added) {
			Network.fireClient("ShopPurchaseResult", player, false, "Purchase failed. Try again.");
			return;
		}
		PlayerDataService.decrement(player, ["Gems"], offer.Price);
		PlayerDataService.increment(player, ["OpenedEggs"], 1);
		Network.fireClient(
			"ShopPurchaseResult",
			player,
			true,
			added.Kept.size() === 0 ? "Pet discarded by Keep Rarity filter." : "You received " + describe(added.Kept[0]) + "!",
		);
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
		const equippedLimit = equippedPetLimit(getUpgradeLevel(data, "EquipPets"));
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
		for (const id of bestPetIds(inventory, equippedPetLimit(getUpgradeLevel(data, "EquipPets")))) best.add(id);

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
