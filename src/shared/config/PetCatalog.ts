import { PetVariant } from "shared/data/PlayerData";

export type PetRarity = "Common" | "Uncommon" | "Rare" | "Epic" | "Legendary";
export type PetMovementType = "Walk" | "Flying";

export interface PetDefinition {
	Id: string;
	Name: string;
	Rarity: PetRarity;
	Multiplier: number;
	Icon?: string;
	Movement: PetMovementType;
	DefaultVariant?: PetVariant;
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

export const PETS_BY_ID = new Map<string, PetDefinition>();
export const PETS_BY_NAME = new Map<string, PetDefinition>();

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
