// server/services/PurchaseService.ts
import { MarketplaceService, Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import {
	DEVELOPER_PRODUCTS,
	GAME_PASSES,
	GamePassId,
	gamePassByAssetId,
	productByProductId,
} from "shared/config/Monetization";
import { PlayerDataService } from "server/services/PlayerDataService";
import { ownsPass } from "shared/config/Monetization"; // или откуда вынесешь
import { PlayerService } from "./PlayerService";

function ensurePassRecord(player: Player, id: GamePassId, giftedBy = 0) {
	const data = PlayerDataService.getData(player);
	if (!data) return false;
	const cur = data.GamePasses[id];
	if (cur?.Owned) return true;
	PlayerDataService.set(player, ["GamePasses", id], {
		Owned: true,
		GiftedBy: giftedBy,
		AcquiredAt: os.time(),
	} as never);
	return true;
}

function grantProduct(player: Player, productKey: string): boolean {
	const data = PlayerDataService.getData(player);
	if (!data) return false;

	if (productKey === "Gems100") {
		PlayerDataService.increment(player, ["Gems"], 100);
		return true;
	}
	if (productKey === "Gems500") {
		PlayerDataService.increment(player, ["Gems"], 500);
		return true;
	}
	return false;
}

/** Синхронизация GamePass из Roblox → профиль (покупка вне игры / старый владелец). */
function syncGamePasses(player: Player) {
	const data = PlayerDataService.getData(player);
	if (!data) return;

	for (const [, def] of pairs(GAME_PASSES)) {
		if (def.AssetId <= 0) continue;
		let owns = false;
		const [ok, result] = pcall(() =>
			MarketplaceService.UserOwnsGamePassAsync(player.UserId as unknown as User, def.AssetId),
		);
		if (ok) owns = result as boolean;
		if (owns && !ownsPass(data, def.Id)) {
			ensurePassRecord(player, def.Id, 0);
		}
	}
}

export const PurchaseService: ServiceModule = {
	Id: "PurchaseService",
	DependsOn: ["PlayerDataService", "PlayerService"],

	Init() {
		// Dev products
		MarketplaceService.ProcessReceipt = (info) => {
			const player = Players.GetPlayerByUserId(info.PlayerId);
			if (!player) return Enum.ProductPurchaseDecision.NotProcessedYet;

			const data = PlayerDataService.getData(player);
			if (!data) return Enum.ProductPurchaseDecision.NotProcessedYet;

			const purchaseId = info.PurchaseId;
			if (data.Receipts[purchaseId]) {
				return Enum.ProductPurchaseDecision.PurchaseGranted;
			}

			const def = productByProductId(info.ProductId);
			if (!def) {
				warn(`[Purchase] Unknown product ${info.ProductId}`);
				return Enum.ProductPurchaseDecision.NotProcessedYet;
			}

			if (!grantProduct(player, def.Id)) {
				return Enum.ProductPurchaseDecision.NotProcessedYet;
			}

			PlayerDataService.set(player, ["Receipts", purchaseId], true);
			return Enum.ProductPurchaseDecision.PurchaseGranted;
		};

		// GamePass купили в сессии
		MarketplaceService.PromptGamePassPurchaseFinished.Connect((player, assetId, wasPurchased) => {
			if (!wasPurchased) return;
			const def = gamePassByAssetId(assetId);
			if (!def) return;
			ensurePassRecord(player, def.Id, 0);
		});

        PlayerService.SessionReady.connect((player) => syncGamePasses(player));
	},
};
