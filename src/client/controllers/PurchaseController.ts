// client/controllers/PurchaseController.ts
import { MarketplaceService, Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { GAME_PASSES, DEVELOPER_PRODUCTS, GamePassId, ProductId } from "shared/config/Monetization";

export const PurchaseController: ServiceModule & {
	promptGamePass(id: GamePassId): void;
	promptProduct(id: ProductId): void;
	getGamePassPrice(id: GamePassId, callback: (price: number | undefined) => void): void;
	getProductPrice(id: ProductId, callback: (price: number | undefined) => void): void;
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

	getGamePassPrice(id: GamePassId, callback: (price: number | undefined) => void) {
		const def = GAME_PASSES[id];
		if (def.AssetId <= 0) {
			callback(undefined);
			return;
		}

		task.spawn(() => {
				const [ok, result] = pcall(() => MarketplaceService.GetProductInfo(def.AssetId, Enum.InfoType.GamePass));
				if (!ok || result === undefined) {
					callback(undefined);
					return;
				}
				const info = result as { PriceInRobux?: number };
				callback(info.PriceInRobux);
			});
	},


 getProductPrice(id: ProductId, callback: (price: number | undefined) => void) {
  const def = DEVELOPER_PRODUCTS[id];
  if (def.ProductId <= 0) {
   callback(undefined);
   return;
  }

  task.spawn(() => {
   const [ok, result] = pcall(() => MarketplaceService.GetProductInfo(def.ProductId, Enum.InfoType.Product));
   if (!ok || result === undefined) {
    callback(undefined);
    return;
   }
   const info = result as { PriceInRobux?: number };
   callback(info.PriceInRobux);
  });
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