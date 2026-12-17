// client/controllers/PurchaseController.ts
import { GroupService, MarketplaceService, Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { AUTO_HATCH_GROUP_ID, GAME_PASSES, DEVELOPER_PRODUCTS, GamePassId, ProductId } from "shared/config/Monetization";

let lifecycle = new Connector();

type ProductInfo = {
 PriceInRobux?: number;
 IconImageAssetId?: number;
};

function getIconImage(assetId: number, infoType: Enum.InfoType, customImage: string | undefined, callback: (image: string | undefined) => void) {
 if (customImage !== undefined && customImage !== "") {
  callback(customImage);
  return;
 }
 if (assetId <= 0) {
  callback(undefined);
  return;
 }

 lifecycle.spawn(() => {
  const [ok, result] = pcall(() => MarketplaceService.GetProductInfo(assetId, infoType));
  if (!ok || result === undefined) {
   callback(undefined);
   return;
  }
  const iconId = (result as ProductInfo).IconImageAssetId;
  callback(iconId !== undefined && iconId > 0 ? "rbxassetid://" + tostring(iconId) : undefined);
 });
}

export const PurchaseController: ServiceModule & {
 promptGamePass(id: GamePassId): void;
 promptAutoHatchGroup(onPromptFinished?: () => void): void;
 promptProduct(id: ProductId): void;
 getGamePassPrice(id: GamePassId, callback: (price: number | undefined) => void): void;
 getProductPrice(id: ProductId, callback: (price: number | undefined) => void): void;
 getGamePassImage(id: GamePassId, callback: (image: string | undefined) => void): void;
 getProductImage(id: ProductId, callback: (image: string | undefined) => void): void;
} = {
 Id: "PurchaseController",

 Init() {
  if (!lifecycle.isConnected()) lifecycle = new Connector();
 },

 Destroy() {
  lifecycle.dispose();
  lifecycle = new Connector();
 },


 promptAutoHatchGroup(onPromptFinished?: () => void) {
  if (AUTO_HATCH_GROUP_ID <= 0) {
   warn("[Purchase] Auto Hatch group is not configured. Set AUTO_HATCH_GROUP_ID for this experience.");
   return;
  }
  lifecycle.spawn(() => {
   const [ok, result] = pcall(() => GroupService.PromptJoinAsync(AUTO_HATCH_GROUP_ID));
   if (!ok) warn("[Purchase] Could not open the Roblox group join prompt: " + tostring(result));
   onPromptFinished?.();
  });
 },

 promptGamePass(id: GamePassId) {
  const def = GAME_PASSES[id];
  if (def.AssetId <= 0) {
   warn(`[Purchase] GamePass ${id} AssetId not set`);
   return;
  }

  const record = PlayerDataController.getData()?.GamePasses?.[id] as
   | { Owned?: boolean; Awarded?: boolean; GiftedBy?: number }
   | undefined;
  if (record?.Owned === true || record?.Awarded === true || (record?.GiftedBy ?? 0) > 0) {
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
  lifecycle.spawn(() => {
   const [ok, result] = pcall(() => MarketplaceService.GetProductInfo(def.AssetId, Enum.InfoType.GamePass));
   callback(ok && result !== undefined ? (result as ProductInfo).PriceInRobux : undefined);
  });
 },

 getProductPrice(id: ProductId, callback: (price: number | undefined) => void) {
  const def = DEVELOPER_PRODUCTS[id];
  if (def.ProductId <= 0) {
   callback(undefined);
   return;
  }
  lifecycle.spawn(() => {
   const [ok, result] = pcall(() => MarketplaceService.GetProductInfo(def.ProductId, Enum.InfoType.Product));
   callback(ok && result !== undefined ? (result as ProductInfo).PriceInRobux : undefined);
  });
 },

 getGamePassImage(id: GamePassId, callback: (image: string | undefined) => void) {
  const def = GAME_PASSES[id];
  getIconImage(def.AssetId, Enum.InfoType.GamePass, def.Image, callback);
 },

 getProductImage(id: ProductId, callback: (image: string | undefined) => void) {
  const def = DEVELOPER_PRODUCTS[id];
  getIconImage(def.ProductId, Enum.InfoType.Product, def.Image, callback);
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