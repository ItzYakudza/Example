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

/** The single source of truth for every pet available in the game. Eggs reference these names. */
export const PETS: PetDefinition[] = [
	{ Id: "MysticLuckyDragon", Name: "Mystic Lucky Dragon", Rarity: "Legendary", Multiplier: 512.99e9, Movement: "Flying" },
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
];

const PETS_BY_ID = new Map<string, PetDefinition>();
const PETS_BY_NAME = new Map<string, PetDefinition>();
for (const pet of PETS) {
	PETS_BY_ID.set(pet.Id, pet);
	PETS_BY_NAME.set(string.lower(pet.Name), pet);
}

export function getCatalogPet(id: string): PetDefinition | undefined {
	return PETS_BY_ID.get(id);
}

export function getCatalogPetByName(name: string): PetDefinition | undefined {
	return PETS_BY_NAME.get(string.lower(name));
}

export interface EggDefinition {
	Id: string;
	Name: string;
	Price: number;
	Color: Color3;
	/** Pet names in hatch order. Definitions are resolved from the shared catalog. */
	Pets: string[];
	Weights: Record<string, number>;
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

/** Returns only rarity tiers currently represented by pets in the central catalog. */
export function getAvailablePetRarities(): PetRarity[] {
	const available = new Set<PetRarity>();
	for (const pet of PETS) available.add(pet.Rarity);
	return PET_RARITY_ORDER.filter(rarity => available.has(rarity));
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
		Pets: ["Mystic Lucky Dragon"], Weights: { "Mystic Lucky Dragon": 1 },
	},
	{
		Id: "Forest", Name: "Forest Egg", Price: 250, Color: Color3.fromRGB(90, 190, 110),
		Pets: ["Bunny", "Fox", "Deer", "Owl", "Treant"],
		Weights: { Bunny: 45, Fox: 30, Deer: 17, Owl: 7, Treant: 1 },
	},
	{
		Id: "Ocean", Name: "Ocean Egg", Price: 2500, Color: Color3.fromRGB(70, 165, 235),
		Pets: ["Crab", "Seal", "Shark", "Dolphin", "Kraken"],
		Weights: { Crab: 45, Seal: 30, Shark: 17, Dolphin: 7, Kraken: 1 },
	},
	{
		Id: "Cosmic", Name: "Cosmic Egg", Price: 25000, Color: Color3.fromRGB(155, 95, 225),
		Pets: ["Alien", "Moon Cat", "Comet", "UFO", "Galaxy Dragon"],
		Weights: { Alien: 45, "Moon Cat": 30, Comet: 17, UFO: 7, "Galaxy Dragon": 1 },
	},
];

const EGGS_BY_ID = new Map<string, EggDefinition>();
for (const egg of EGGS) EGGS_BY_ID.set(egg.Id, egg);

export function getEgg(id: string): EggDefinition | undefined {
	return EGGS_BY_ID.get(id);
}

export function getPet(id: string): PetDefinition | undefined {
	return getCatalogPet(id);
}

export function getPetByName(name: string): PetDefinition | undefined {
	return getCatalogPetByName(name);
}

/** Resolve an egg's ordered name list into centralized pet definitions. */
export function getEggPets(egg: EggDefinition): PetDefinition[] {
	const result: PetDefinition[] = [];
	for (const name of egg.Pets) {
		const pet = getPetByName(name);
		if (pet) result.push(pet);
		else warn(`[Pets] Egg "${egg.Id}" references unknown pet "${name}"`);
	}
	return result;
}

// ---------------------------------------------------------------------------
// Rolling
// ---------------------------------------------------------------------------
export function rollPet(egg: EggDefinition): PetDefinition {
	let total = 0;
	for (const name of egg.Pets) total += egg.Weights[name] ?? 0;
	let roll = math.random() * total;
	for (const name of egg.Pets) {
		roll -= egg.Weights[name] ?? 0;
		if (roll <= 0) {
			const pet = getPetByName(name);
			if (pet) return pet;
		}
	}
	const fallback = getPetByName(egg.Pets[egg.Pets.size() - 1] ?? "");
	assert(fallback, `[Pets] Egg "${egg.Id}" has no valid pets`);
	return fallback;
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
	const petName = getPet(petId)?.Name ?? petId;
	let total = 0;
	for (const name of egg.Pets) total += egg.Weights[name] ?? 0;
	const weight = egg.Pets.includes(petName) ? egg.Weights[petName] ?? 0 : 0;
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
