// shared/config/Monetization.ts
// Единый реестр Game Pass / Developer Product.
// ID из Create → замени PLACEHOLDER на реальные числа из Creator Dashboard.

export type GamePassId = "AutoClickerPro";
export type ProductId = "Gems100" | "Gems500";

export interface GamePassDef {
	Id: GamePassId;
	/** MarketplaceService GamePassId */
	AssetId: number;
	Name: string;
	Description: string;
}

export interface ProductDef {
	Id: ProductId;
	/** Developer Product id */
	ProductId: number;
	Name: string;
}

/** Game Pass: постоянные штуки, удобно дарить позже. */
export const GAME_PASSES: { readonly [K in GamePassId]: GamePassDef } = {
	AutoClickerPro: {
		Id: "AutoClickerPro",
		AssetId: 2104044862,
		Name: "Auto Clicker Pro",
		Description: "Faster autoclicker, always available",
	},
};

/** Developer Products: одноразовые покупки (гемы и т.п.). */
export const DEVELOPER_PRODUCTS: { readonly [K in ProductId]: ProductDef } = {
	Gems100: { Id: "Gems100", ProductId: 0, Name: "+100 Gems" },
	Gems500: { Id: "Gems500", ProductId: 0, Name: "+500 Gems" },
};

/** Кликов/сек от Pro-пасса (поверх/вместо апгрейда — см. AutoClickerService). */
export const PASS_AUTO_RATE = 20;

/** Множитель Pro к обычному auto rate, если оба активны. */
export const PASS_AUTO_MULT = 1.5;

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
		GiftedBy: giftedBy,
		AcquiredAt: os.time(),
	};
}