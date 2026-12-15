import { PetVariant } from "shared/data/PlayerData";

export type { PetVariant };
export type PetRarity = "Common" | "Uncommon" | "Rare" | "Epic" | "Legendary";
export type PetMovementType = "Walk" | "Flying";

export interface PetDefinition {
	Id: string;
	Name: string;
	Rarity: PetRarity;
	Multiplier: number;
	Icon?: string;
	Weight: number;
	Movement: PetMovementType;
}
export interface EggDefinition {
	Id: string;
	Name: string;
	Price: number;
	Color: Color3;
	Pets: PetDefinition[];
	GuaranteedVariants?: PetVariant[];
	GuaranteedShiny?: boolean;
}
export interface PetLike {
	PetId: string;
	Equipped: boolean;
	Variant?: PetVariant;
	Shiny?: boolean;
}

// ---------------------------------------------------------------------------
// Limits and world layout
// ---------------------------------------------------------------------------
export const BASE_EQUIPPED_PETS = 3;
export const EQUIPPED_PETS_PER_UPGRADE = 2;
export const MAX_EQUIPPED_PETS = BASE_EQUIPPED_PETS + EQUIPPED_PETS_PER_UPGRADE * 2;
export const BASE_PET_INVENTORY = 100;
export const PET_STORAGE_PER_UPGRADE = 50;
export const MAX_PET_INVENTORY = BASE_PET_INVENTORY + PET_STORAGE_PER_UPGRADE * 2;

export function equippedPetLimit(level: number): number {
	return math.min(BASE_EQUIPPED_PETS + math.max(0, math.floor(level)) * EQUIPPED_PETS_PER_UPGRADE, MAX_EQUIPPED_PETS);
}

export function petInventoryLimit(level: number): number {
	return math.min(BASE_PET_INVENTORY + math.max(0, math.floor(level)) * PET_STORAGE_PER_UPGRADE, MAX_PET_INVENTORY);
}
export const EGG_INTERACTION_DISTANCE = 11;
export const EGG_WORLD_LAYOUT = {
	Size: new Vector3(3.1, 4.4, 3.1),
	HorizontalSpacing: 7,
	HeightOffset: 3,
	ForwardOffset: 8,
} as const;

/** Instance names shared by the server (creates eggs) and the client (finds eggs and optional pet models). */
export const PET_EGGS_FOLDER = "PetEggs";
export const PET_MODELS_FOLDER = "PetModels";
export const EGG_ID_ATTRIBUTE = "EggId";
export function eggPartName(eggId: string): string {
	return eggId + "Egg";
}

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

export const VARIANT_MULTIPLIERS: Record<PetVariant, number> = {
	Normal: 1,
	Gold: 2,
	Rainbow: 5,
};
export const SHINY_MULTIPLIER = 2;
export const RARITY_MULTIPLIERS: Record<PetRarity, number> = {
	Common: 1,
	Uncommon: 1.15,
	Rare: 1.3,
	Epic: 1.6,
	Legendary: 2,
};
export const VARIANT_CHANCES: Record<PetVariant, number> = {
	Normal: 90,
	Gold: 8,
	Rainbow: 2,
};
export const SHINY_CHANCE = 5;

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------
export const EGGS: EggDefinition[] = [
	{
		Id: "Mystic", Name: "Mystic Egg", Price: 0, Color: Color3.fromRGB(105, 75, 190),
		GuaranteedVariants: ["Gold", "Rainbow"], GuaranteedShiny: true,
		Pets: [
			{ Id: "MysticLuckyDragon", Name: "Mystic Lucky Dragon", Rarity: "Legendary", Multiplier: 512.99e9, Weight: 1, Movement: "Flying" },
		],
	},
	{
		Id: "Forest", Name: "Forest Egg", Price: 250, Color: Color3.fromRGB(90, 190, 110), Pets: [
			{ Id: "Bunny", Name: "Bunny", Rarity: "Common", Multiplier: 1.10, Weight: 45, Movement: "Walk", },
			{ Id: "Fox", Name: "Fox", Rarity: "Common", Multiplier: 1.15, Weight: 30, Movement: "Walk", },
			{ Id: "Deer", Name: "Deer", Rarity: "Uncommon", Multiplier: 1.25, Weight: 17, Movement: "Walk", },
			{ Id: "Owl", Name: "Owl", Rarity: "Rare", Multiplier: 1.5, Weight: 7, Movement: "Flying", },
			{ Id: "Treant", Name: "Treant", Rarity: "Legendary", Multiplier: 2.5, Weight: 1, Movement: "Walk", },
		],
	},
	{
		Id: "Ocean", Name: "Ocean Egg", Price: 2500, Color: Color3.fromRGB(70, 165, 235), Pets: [
			{ Id: "Crab", Name: "Crab", Rarity: "Common", Multiplier: 1.2, Weight: 45, Movement: "Walk", },
			{ Id: "Seal", Name: "Seal", Rarity: "Common", Multiplier: 1.3, Weight: 30, Movement: "Walk", },
			{ Id: "Shark", Name: "Shark", Rarity: "Uncommon", Multiplier: 1.5, Weight: 17, Movement: "Walk", },
			{ Id: "Dolphin", Name: "Dolphin", Rarity: "Epic", Multiplier: 2, Weight: 7, Movement: "Walk", },
			{ Id: "Kraken", Name: "Kraken", Rarity: "Legendary", Multiplier: 3.5, Weight: 1, Movement: "Walk", },
		],
	},
	{
		Id: "Cosmic", Name: "Cosmic Egg", Price: 25000, Color: Color3.fromRGB(155, 95, 225), Pets: [
			{ Id: "Alien", Name: "Alien", Rarity: "Common", Multiplier: 1.5, Weight: 45, Movement: "Flying", },
			{ Id: "MoonCat", Name: "Moon Cat", Rarity: "Uncommon", Multiplier: 1.8, Weight: 30, Movement: "Walk", },
			{ Id: "Comet", Name: "Comet", Rarity: "Rare", Multiplier: 2.2, Weight: 17, Movement: "Flying", },
			{ Id: "UFO", Name: "UFO", Rarity: "Epic", Multiplier: 3, Weight: 7, Movement: "Flying", },
			{ Id: "GalaxyDragon", Name: "Galaxy Dragon", Rarity: "Legendary", Multiplier: 5, Weight: 1, Movement: "Flying", },
		],
	},
];

const EGGS_BY_ID = new Map<string, EggDefinition>();
const PETS_BY_ID = new Map<string, PetDefinition>();
for (const egg of EGGS) {
	EGGS_BY_ID.set(egg.Id, egg);
	for (const pet of egg.Pets) PETS_BY_ID.set(pet.Id, pet);
}

export function getEgg(id: string): EggDefinition | undefined {
	return EGGS_BY_ID.get(id);
}

export function getPet(id: string): PetDefinition | undefined {
	return PETS_BY_ID.get(id);
}

// ---------------------------------------------------------------------------
// Rolling
// ---------------------------------------------------------------------------
export function rollPet(egg: EggDefinition): PetDefinition {
	let total = 0;
	for (const pet of egg.Pets) total += pet.Weight;
	let roll = math.random() * total;
	for (const pet of egg.Pets) {
		roll -= pet.Weight;
		if (roll <= 0) return pet;
	}
	return egg.Pets[egg.Pets.size() - 1];
}

export function rollVariant(): PetVariant {
	const roll = math.random() * 100;
	if (roll < VARIANT_CHANCES.Rainbow) return "Rainbow";
	if (roll < VARIANT_CHANCES.Rainbow + VARIANT_CHANCES.Gold) return "Gold";
	return "Normal";
}

export function rollShiny(): boolean {
	return math.random() * 100 < SHINY_CHANCE;
}

export function getPetChance(egg: EggDefinition, petId: string): number {
	let total = 0;
	let weight = 0;
	for (const pet of egg.Pets) {
		total += pet.Weight;
		if (pet.Id === petId) weight = pet.Weight;
	}
	return total > 0 ? (weight / total) * 100 : 0;
}

// ---------------------------------------------------------------------------
// Power
// ---------------------------------------------------------------------------
export function getPetMultiplier(pet: PetLike): number {
	const definition = getPet(pet.PetId);
	if (!definition) return 1;
	const variant = pet.Variant ?? "Normal";
	return (
		definition.Multiplier *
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
