import { MAX_EQUIPPED_PETS } from "shared/config/PetCapacity";
export type PetRarity = "Common" | "Uncommon" | "Rare" | "Epic" | "Legendary";
export type PetVariant = "Normal" | "Gold" | "Rainbow";
export type PetMovementType = "Walk" | "Flying";

export interface PetDefinition {
	Id: string;
	Name: string;
	Rarity: PetRarity;
	Multiplier: number;
	Icon?: string;
	Movement: PetMovementType;
}

/** The single source of truth for every pet available in the game. */
export const PETS: PetDefinition[] = [
	{ Id: "MysticLuckyDragon", Name: "Mystic Lucky Dragon", Rarity: "Legendary", Multiplier: 6, Movement: "Flying" },
	{ Id: "Bunny", Name: "Bunny", Rarity: "Common", Multiplier: 1.10, Movement: "Walk" },
	{ Id: "Fox", Name: "Fox", Rarity: "Common", Multiplier: 1.15, Movement: "Walk" },
	{ Id: "Deer", Name: "Deer", Rarity: "Uncommon", Multiplier: 1.25, Movement: "Walk" },
	{ Id: "Owl", Name: "Owl", Rarity: "Rare", Multiplier: 1.5, Movement: "Flying" },
	{ Id: "Treant", Name: "Treant", Rarity: "Legendary", Multiplier: 2.5, Movement: "Walk" },
	{ Id: "Crab", Name: "Crab", Rarity: "Common", Multiplier: 1.2, Movement: "Walk" },
	{ Id: "Seal", Name: "Seal", Rarity: "Common", Multiplier: 1.3, Movement: "Walk" },
	{ Id: "Shark", Name: "Shark", Rarity: "Uncommon", Multiplier: 1.5, Movement: "Walk" },
	{ Id: "Dolphin", Name: "Dolphin", Rarity: "Epic", Multiplier: 2, Movement: "Walk" },
	{ Id: "Kraken", Name: "Kraken", Rarity: "Legendary", Multiplier: 3.5, Movement: "Walk" },
	{ Id: "Alien", Name: "Alien", Rarity: "Common", Multiplier: 1.5, Movement: "Flying" },
	{ Id: "MoonCat", Name: "Moon Cat", Rarity: "Uncommon", Multiplier: 1.8, Movement: "Walk" },
	{ Id: "Comet", Name: "Comet", Rarity: "Rare", Multiplier: 2.2, Movement: "Flying" },
	{ Id: "UFO", Name: "UFO", Rarity: "Epic", Multiplier: 3, Movement: "Flying" },
	{ Id: "GalaxyDragon", Name: "Galaxy Dragon", Rarity: "Legendary", Multiplier: 5, Movement: "Flying" },
	{ Id: "MultidimensionalDragon", Name: "Multidimensional Dragon", Rarity: "Legendary", Multiplier: 6, Movement: "Flying" },
];

const PETS_BY_ID = new Map<string, PetDefinition>();
const PETS_BY_NAME = new Map<string, PetDefinition>();
for (const pet of PETS) {
	PETS_BY_ID.set(pet.Id, pet);
	PETS_BY_NAME.set(string.lower(pet.Name), pet);
}

export function getPet(id: string): PetDefinition | undefined {
	return PETS_BY_ID.get(id);
}

export function getPetByName(name: string): PetDefinition | undefined {
	return PETS_BY_NAME.get(string.lower(name));
}

export interface PetLike {
	PetId: string;
	Equipped: boolean;
	Level?: number;
	Variant?: PetVariant;
	Shiny?: boolean;
}

// ---------------------------------------------------------------------------
// Limits and world layout
// ---------------------------------------------------------------------------
export {
	BASE_EQUIPPED_PETS,
	EQUIPPED_PETS_PER_UPGRADE,
	MAX_EQUIPPED_PETS,
	BASE_PET_INVENTORY,
	PET_STORAGE_PER_UPGRADE,
	MAX_PET_INVENTORY,
	equippedPetLimit,
	petInventoryLimit,
} from "shared/config/PetCapacity";

export const PET_MODELS_FOLDER = "PetModels";

/** How followers trail their owner. Distances are in studs. */
export const PET_FOLLOW = {
	Spacing: 3.2,
	BehindOffset: 4,
	RowSpacing: 2.8,
	PerRow: 8,
	HoverHeight: 1.4,
	BobHeight: 0.22,
	/** Owners closer than this to the camera are updated every frame. */
	NearDistance: 70,
	/** Followers of owners farther than this are hidden. */
	CullDistance: 160,
} as const;

// ---------------------------------------------------------------------------
// Rarity, variants and multipliers
// ---------------------------------------------------------------------------
export const PET_RARITY_ORDER: readonly PetRarity[] = ["Common", "Uncommon", "Rare", "Epic", "Legendary"];
export function rarityRank(rarity: PetRarity): number {
	return PET_RARITY_ORDER.indexOf(rarity);
}

/** Returns only rarity tiers currently represented by pets in the central catalog. */
export function getAvailablePetRarities(): PetRarity[] {
	const available = new Set<PetRarity>();
	for (const pet of PETS) available.add(pet.Rarity);
	return PET_RARITY_ORDER.filter(rarity => available.has(rarity));
}

export const VARIANT_MULTIPLIERS: Record<PetVariant, number> = {
	Normal: 1,
	Gold: 1.5,
	Rainbow: 2.5,
};
export const SHINY_MULTIPLIER = 1.5;
export const RARITY_MULTIPLIERS: Record<PetRarity, number> = {
	Common: 1,
	Uncommon: 1.15,
	Rare: 1.3,
	Epic: 1.6,
	Legendary: 2,
};
export const SHINY_CHANCE = 1;

export function rollShiny(): boolean {
	return math.random() * 100 < SHINY_CHANCE;
}

export function getPetMultiplier(pet: PetLike): number {
	const definition = getPet(pet.PetId);
	if (!definition) return 1;
	const variant = pet.Variant ?? "Normal";
	return (
		(1 + definition.Multiplier * 0.1) *
		(1 + 0.22 * ((pet.Level ?? 1) - 1)) *
		RARITY_MULTIPLIERS[definition.Rarity] *
		(VARIANT_MULTIPLIERS[variant] ?? 1) *
		(pet.Shiny ? SHINY_MULTIPLIER : 1)
	);
}

/**
 * Equipped pets add their bonuses instead of multiplying each other exponentially.
 * Only the first MAX_EQUIPPED_PETS equipped pets count, so corrupted or legacy data cannot exceed the team size.
 */
export function equippedPetMultiplier(pets: PetLike[]): number {
	let multiplier = 1;
	let counted = 0;
	for (const pet of pets) {
		if (!pet.Equipped || counted >= MAX_EQUIPPED_PETS) continue;
		counted++;
		multiplier += math.max(0, getPetMultiplier(pet) - 1);
	}
	return multiplier;
}

/** Ids of the strongest pets (ties: older first), in order. Does not reorder or mutate the input. */
export function bestPetIds<T extends PetLike & { Id: string; AcquiredAt?: number }>(
	pets: readonly T[],
	count: number = MAX_EQUIPPED_PETS,
): string[] {
	const power = new Map<string, number>();
	const sorted: T[] = [];
	for (const pet of pets) {
		power.set(pet.Id, getPetMultiplier(pet));
		sorted.push(pet);
	}
	sorted.sort((a, b) => {
		const pa = power.get(a.Id) ?? 1;
		const pb = power.get(b.Id) ?? 1;
		if (pa !== pb) return pa > pb;
		const ta = a.AcquiredAt ?? 0;
		const tb = b.AcquiredAt ?? 0;
		if (ta !== tb) return ta < tb;
		return a.Id < b.Id;
	});
	const ids: string[] = [];
	for (let i = 0; i < sorted.size() && i < count; i++) ids.push(sorted[i].Id);
	return ids;
}
