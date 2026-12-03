// client/controllers/PurchaseController.ts
import { MarketplaceService, Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { GAME_PASSES, DEVELOPER_PRODUCTS, GamePassId, ProductId } from "shared/config/Monetization";

export const PurchaseController: ServiceModule & {
	promptGamePass(id: GamePassId): void;
	promptProduct(id: ProductId): void;
} = {
	Id: "PurchaseController",

	promptGamePass(id: GamePassId) {
		const def = GAME_PASSES[id];
		if (def.AssetId <= 0) {
			warn(`[Purchase] GamePass ${id} AssetId not set`);
			return;
		}
		MarketplaceService.PromptGamePassPurchase(Players.LocalPlayer, def.AssetId);
	},

	promptProduct(id: ProductId) {
		const def = DEVELOPER_PRODUCTS[id];
		if (def.ProductId <= 0) {
			warn(`[Purchase] Product ${id} ProductId not set`);
			return;
		}
		MarketplaceService.PromptProductPurchase(Players.LocalPlayer, def.ProductId);
	},
};