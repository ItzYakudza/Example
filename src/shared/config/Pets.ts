export type PetRarity = "Common" | "Uncommon" | "Rare" | "Epic" | "Legendary";
export type PetVariant = "Normal" | "Gold" | "Rainbow";

export interface PetDefinition {
 Id: string;
 Name: string;
 Rarity: PetRarity;
 Multiplier: number;
 Emoji: string;
 Weight: number;
}
export interface EggDefinition {
 Id: string;
 Name: string;
 Price: number;
 Color: Color3;
 Pets: PetDefinition[];
}
export interface PetLike {
 PetId: string;
 Equipped: boolean;
 Variant?: PetVariant;
 Shiny?: boolean;
}

export const MAX_EQUIPPED_PETS = 3;
export const EGG_INTERACTION_DISTANCE = 22;
export const EGG_WORLD_LAYOUT = {
 Size: new Vector3(3.2, 4, 3.2),
 HorizontalSpacing: 7,
 HeightOffset: 3,
 ForwardOffset: 8,
} as const;
export const PET_RARITY_COLORS: Record<PetRarity, Color3> = {
 Common: Color3.fromRGB(155, 165, 185),
 Uncommon: Color3.fromRGB(80, 205, 120),
 Rare: Color3.fromRGB(75, 160, 245),
 Epic: Color3.fromRGB(185, 100, 245),
 Legendary: Color3.fromRGB(255, 190, 65),
};
export const MAX_PET_INVENTORY = 200;
export const HATCH_COUNTS = [1, 3, 8] as const;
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

export const EGGS: EggDefinition[] = [
 { Id:"Forest", Name:"Forest Egg", Price:250, Color:Color3.fromRGB(90,190,110), Pets:[
  {Id:"Bunny",Name:"Bunny",Rarity:"Common",Multiplier:1.10,Emoji:"🐰",Weight:45},
  {Id:"Fox",Name:"Fox",Rarity:"Common",Multiplier:1.15,Emoji:"🦊",Weight:30},
  {Id:"Deer",Name:"Deer",Rarity:"Uncommon",Multiplier:1.25,Emoji:"🦌",Weight:17},
  {Id:"Owl",Name:"Owl",Rarity:"Rare",Multiplier:1.5,Emoji:"🦉",Weight:7},
  {Id:"Treant",Name:"Treant",Rarity:"Legendary",Multiplier:2.5,Emoji:"🌳",Weight:1},
 ]},
 { Id:"Ocean", Name:"Ocean Egg", Price:2500, Color:Color3.fromRGB(70,165,235), Pets:[
  {Id:"Crab",Name:"Crab",Rarity:"Common",Multiplier:1.2,Emoji:"🦀",Weight:45},
  {Id:"Seal",Name:"Seal",Rarity:"Common",Multiplier:1.3,Emoji:"🦭",Weight:30},
  {Id:"Shark",Name:"Shark",Rarity:"Uncommon",Multiplier:1.5,Emoji:"🦈",Weight:17},
  {Id:"Dolphin",Name:"Dolphin",Rarity:"Epic",Multiplier:2,Emoji:"🐬",Weight:7},
  {Id:"Kraken",Name:"Kraken",Rarity:"Legendary",Multiplier:3.5,Emoji:"🐙",Weight:1},
 ]},
 { Id:"Cosmic", Name:"Cosmic Egg", Price:25000, Color:Color3.fromRGB(155,95,225), Pets:[
  {Id:"Alien",Name:"Alien",Rarity:"Common",Multiplier:1.5,Emoji:"👽",Weight:45},
  {Id:"MoonCat",Name:"Moon Cat",Rarity:"Uncommon",Multiplier:1.8,Emoji:"🐈",Weight:30},
  {Id:"Comet",Name:"Comet",Rarity:"Rare",Multiplier:2.2,Emoji:"☄️",Weight:17},
  {Id:"UFO",Name:"UFO",Rarity:"Epic",Multiplier:3,Emoji:"🛸",Weight:7},
  {Id:"GalaxyDragon",Name:"Galaxy Dragon",Rarity:"Legendary",Multiplier:5,Emoji:"🐉",Weight:1},
 ]},
];

export function getEgg(id: string): EggDefinition | undefined {
 for (const egg of EGGS) if (egg.Id === id) return egg;
 return undefined;
}

export function getPet(id: string): PetDefinition | undefined {
 for (const egg of EGGS) for (const pet of egg.Pets) if (pet.Id === id) return pet;
 return undefined;
}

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

export function getPetMultiplier(pet: PetLike): number {
 const definition = getPet(pet.PetId);
 if (!definition) return 1;
 const variant = pet.Variant ?? "Normal";
 return definition.Multiplier * RARITY_MULTIPLIERS[definition.Rarity] * (VARIANT_MULTIPLIERS[variant] ?? 1) * (pet.Shiny ? SHINY_MULTIPLIER : 1);
}

export function getPetChance(egg: EggDefinition, petId: string): number {
 let total = 0;
 let weight = 0;
 for (const pet of egg.Pets) {
  total += pet.Weight;
  if (pet.Id === petId) weight = pet.Weight;
 }
 return total > 0 ? weight / total * 100 : 0;
}

export function equippedPetMultiplier(pets: PetLike[]): number {
 let multiplier = 1;
 for (const pet of pets) if (pet.Equipped) multiplier *= getPetMultiplier(pet);
 return multiplier;
}
