import { EggDefinition, EGGS } from "shared/config/Pets";

export interface GemShopEggOffer {
 Id: string;
 EggId: string;
 Name: string;
 Description: string;
 Price: number;
}

/** Pet eggs available directly from the gem shop. World eggs remain purchasable with clicks. */
export const GEM_SHOP_EGGS: readonly GemShopEggOffer[] = [
 { Id: "ForestGem", EggId: "Forest", Name: "Forest Egg", Description: "A starter pet with a chance at a Treant", Price: 25 },
 { Id: "OceanGem", EggId: "Ocean", Name: "Ocean Egg", Description: "Discover ocean pets, including the Kraken", Price: 125 },
 { Id: "CosmicGem", EggId: "Cosmic", Name: "Cosmic Egg", Description: "Rare cosmic pets and the Galaxy Dragon", Price: 500 },
];

export function getGemShopOffer(id: string): GemShopEggOffer | undefined {
 return GEM_SHOP_EGGS.find(offer => offer.Id === id);
}

export function getGemShopEgg(offer: GemShopEggOffer): EggDefinition | undefined {
 return EGGS.find(egg => egg.Id === offer.EggId);
}
