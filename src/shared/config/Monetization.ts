// shared/config/Monetization.ts
// Single source of truth for game passes, developer products and monetization perks.

import type { PlayerData } from "shared/data/PlayerData";

export type GamePassId = "AutoRebirth" | "VIP" | "ExtraStorage1" | "ExtraStorage2" | "ExtraStorage3";
export type ProductId =
	| "GemPack1"
	| "GemPack2"
	| "GemPack3"
	| "GemPack4"
	| "GemPack5"
	| "GemPack6"
	| "SkipQuest";

export interface GamePassDef {
	Id: GamePassId;
	/** MarketplaceService GamePassId. Fill in the IDs from Creator Dashboard. */
	AssetId: number;
	Name: string;
	Description: string;
	Image?: string;
}

export interface ProductDef {
	Id: ProductId;
	/** Developer Product ID. Fill in the IDs from Creator Dashboard. */
	ProductId: number;
	Name: string;
	Description: string;
	/** Base gem grant for gem packs. Actual grant is calculated server-side. */
	BaseGems?: number;
	Image?: string;
}

export const GAME_PASS_IDS: readonly GamePassId[] = [
	"AutoRebirth",
	"VIP",
	"ExtraStorage1",
	"ExtraStorage2",
	"ExtraStorage3",
];

export const DEVELOPER_PRODUCT_IDS: readonly ProductId[] = [
	"GemPack1",
	"GemPack2",
	"GemPack3",
	"GemPack4",
	"GemPack5",
	"GemPack6",
	"SkipQuest",
];

/** Set this when Auto Hatch should use a community group different from the experience owner. */
export const AUTO_HATCH_GROUP_ID_OVERRIDE = 0;

/** For group-owned experiences, the owner group is used unless an explicit group override is configured. */
export const AUTO_HATCH_GROUP_ID = AUTO_HATCH_GROUP_ID_OVERRIDE > 0
	? AUTO_HATCH_GROUP_ID_OVERRIDE
	: game.CreatorType === Enum.CreatorType.Group
		? game.CreatorId
		: 0;

export const VIP_CLICK_MULTIPLIER = 1.1;
export const VIP_GEM_MULTIPLIER = 1.1;

export const EXTRA_STORAGE_SLOTS: Record<"ExtraStorage1" | "ExtraStorage2" | "ExtraStorage3", number> = {
	ExtraStorage1: 50,
	ExtraStorage2: 100,
	ExtraStorage3: 200,
};

export const GAME_PASSES: { readonly [K in GamePassId]: GamePassDef } = {
	AutoRebirth: {
		Id: "AutoRebirth",
		AssetId: 2108397327,
		Name: "Auto Rebirth",
		Description: "Automatically perform affordable Rebirths using your unlocked options.",
	},
	VIP: {
		Id: "VIP",
		AssetId: 2104044862,
		Name: "VIP",
		Description: "Earn 10% more Clicks and Gems from gameplay rewards.",
	},
	ExtraStorage1: {
		Id: "ExtraStorage1",
		AssetId: 2129682395,
		Name: "Extra Storage 1",
		Description: "Permanently adds 50 pet storage slots.",
	},
	ExtraStorage2: {
		Id: "ExtraStorage2",
		AssetId: 2129822368,
		Name: "Extra Storage 2",
		Description: "Permanently adds 100 pet storage slots.",
	},
	ExtraStorage3: {
		Id: "ExtraStorage3",
		AssetId: 2128664392,
		Name: "Extra Storage 3",
		Description: "Permanently adds 200 pet storage slots.",
	},
};

export const DEVELOPER_PRODUCTS: { readonly [K in ProductId]: ProductDef } = {
	GemPack1: { Id: "GemPack1", ProductId: 3747314871, Name: "Starter Pack", Description: "A first boost of Gems for your next upgrades.", BaseGems: 100 },
	GemPack2: { Id: "GemPack2", ProductId: 3747315097, Name: "Extra Bundle", Description: "Extra Gems to unlock more of your Upgrade Tree.", BaseGems: 250 },
	GemPack3: { Id: "GemPack3", ProductId: 3747315194, Name: "Value Pack", Description: "A better-value bundle for growing your build.", BaseGems: 600 },
	GemPack4: { Id: "GemPack4", ProductId: 3747315268, Name: "Large Pack", Description: "A large reserve of Gems for major upgrades.", BaseGems: 1500 },
	GemPack5: { Id: "GemPack5", ProductId: 3747315349, Name: "Mega Bundle", Description: "A substantial Gem boost for long-term progression.", BaseGems: 4000 },
	GemPack6: { Id: "GemPack6", ProductId: 3747315484, Name: "Ultimate Vault", Description: "The biggest Gem bundle for your next milestones.", BaseGems: 10000 },
	SkipQuest: { Id: "SkipQuest", ProductId: 3747315649, Name: "Skip Quest", Description: "Complete one active quest and receive its normal reward." },
};

/** Rebirth progress improves the grant, while the six base package tiers remain clearly separated. */
export function getGemPackAmount(id: ProductId, rebirths: number): number {
	const base = DEVELOPER_PRODUCTS[id].BaseGems ?? 0;
	if (base <= 0) return 0;
	const safeRebirths = typeIs(rebirths, "number") && rebirths > 0 && rebirths < math.huge
		? rebirths
		: 0;
	const multiplier = 1 + math.min(2, math.sqrt(safeRebirths) * 0.05);
	return math.floor(base * multiplier);
}

export function gamePassByAssetId(assetId: number): GamePassDef | undefined {
	for (const [, def] of pairs(GAME_PASSES)) {
		if (def.AssetId === assetId && def.AssetId > 0) return def;
	}
	return undefined;
}

export function productByProductId(productId: number): ProductDef | undefined {
	for (const [, def] of pairs(DEVELOPER_PRODUCTS)) {
		if (def.ProductId === productId && def.ProductId > 0) return def;
	}
	return undefined;
}

export function isGamePassId(id: string): id is GamePassId {
	return GAME_PASSES[id as GamePassId] !== undefined;
}

export function ownsPass(data: PlayerData, id: GamePassId): boolean {
	return data.GamePasses?.[id]?.Owned === true;
}

export function extraStorageSlots(data: PlayerData): number {
	let slots = 0;
	if (ownsPass(data, "ExtraStorage1")) slots += EXTRA_STORAGE_SLOTS.ExtraStorage1;
	if (ownsPass(data, "ExtraStorage2")) slots += EXTRA_STORAGE_SLOTS.ExtraStorage2;
	if (ownsPass(data, "ExtraStorage3")) slots += EXTRA_STORAGE_SLOTS.ExtraStorage3;
	return slots;
}

export function grantPass(data: PlayerData, id: GamePassId, giftedBy = 0): void {
	data.GamePasses[id] = {
		Owned: true,
		Awarded: giftedBy > 0,
		GiftedBy: giftedBy,
		AcquiredAt: os.time(),
	};
}
