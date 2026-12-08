// shared/config/Monetization.ts
// Единый реестр Game Pass / Developer Product.

import { PlayerData } from "shared/data/PlayerData";

export type GamePassId = "AutoClicker" | "AutoRebirth";
export type ProductId = "Gems100" | "Gems500";

export interface GamePassDef {
	Id: GamePassId;
	/** MarketplaceService GamePassId */
	AssetId: number;
	Name: string;
	Description: string;
	/** Optional custom image URL or rbxassetid URI. */
	Image?: string;
}

export interface ProductDef {
	Id: ProductId;
	/** Developer Product id */
	ProductId: number;
	Name: string;
	/** Optional custom image URL or rbxassetid URI. */
	Image?: string;
}

/** Game Pass: постоянные штуки, удобно дарить позже. */
export const GAME_PASSES: { readonly [K in GamePassId]: GamePassDef } = {
	AutoClicker: {
		Id: "AutoClicker",
		AssetId: 2104044862,
		Name: "Auto Clicker",
		Description: "Faster autoclicker, always available",
	},
	AutoRebirth: {
		Id: "AutoRebirth",
		AssetId: 2108397327,
		Name: "Auto Rebirth",
		Description: "Automatically rebirth using unlocked rebirth options",
	},
};

/** Developer Products: одноразовые покупки (гемы и т.п.). */
export const DEVELOPER_PRODUCTS: { readonly [K in ProductId]: ProductDef } = {
	Gems100: { Id: "Gems100", ProductId: 0, Name: "+100 Gems" },
	Gems500: { Id: "Gems500", ProductId: 0, Name: "+500 Gems" },
};

export function gamePassByAssetId(assetId: number): GamePassDef | undefined {
	for (const [, def] of pairs(GAME_PASSES)) {
		if (def.AssetId === assetId) return def;
	}
	return undefined;
}

export function productByProductId(productId: number): ProductDef | undefined {
	for (const [, def] of pairs(DEVELOPER_PRODUCTS)) {
		if (def.ProductId === productId) return def;
	}
	return undefined;
}

export function isGamePassId(id: string): id is GamePassId {
	return GAME_PASSES[id as GamePassId] !== undefined;
}

export function ownsPass(data: PlayerData, id: GamePassId): boolean {
	const rec = data.GamePasses[id];
	return rec !== undefined && rec.Owned === true;
}

export function grantPass(data: PlayerData, id: GamePassId, giftedBy = 0): void {
	data.GamePasses[id] = {
		Owned: true,
		Awarded: giftedBy > 0,
		GiftedBy: giftedBy,
		AcquiredAt: os.time(),
	};
}