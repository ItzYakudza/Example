// server/services/PurchaseService.ts
import { MarketplaceService, Players } from "@rbxts/services";
import { Connector } from "shared/Connector";
import { ServiceModule } from "shared/Bootstrap";
import {
	DEVELOPER_PRODUCTS,
	GAME_PASSES,
	GamePassId,
	gamePassByAssetId,
	productByProductId,
	getGemPackAmount,
	ProductId,
	ownsPass,
} from "shared/config/Monetization";
import { PlayerDataService } from "server/services/PlayerDataService";
import { QuestService } from "server/services/QuestService";
import { PlayerService } from "./PlayerService";
import { Network } from "shared/network/Network";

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

	if (productKey === "SkipQuest") {
		return QuestService.skipMostAdvanced(player);
	}

	const gemAmount = getGemPackAmount(productKey as ProductId, data.Rebirths);
	return gemAmount > 0 && PlayerDataService.increment(player, ["Gems"], gemAmount);
}

let lifecycle = new Connector();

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
	DependsOn: ["PlayerDataService", "PlayerService", "QuestService"],

	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		// Dev products
		const processReceipt = (info: ReceiptInfo) => {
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
				Network.fireClient("ShopPurchaseResult", player, false, "Purchase could not be completed. Please try again.");
				return Enum.ProductPurchaseDecision.NotProcessedYet;
			}

			if (!PlayerDataService.set(player, ["Receipts", purchaseId], true)) {
				return Enum.ProductPurchaseDecision.NotProcessedYet;
			}
			Network.fireClient("ShopPurchaseResult", player, true, def.Name + " added to your account!");
			return Enum.ProductPurchaseDecision.PurchaseGranted;
		};
		MarketplaceService.ProcessReceipt = processReceipt;
		lifecycle.add(() => {
			if (MarketplaceService.ProcessReceipt === processReceipt) MarketplaceService.ProcessReceipt = undefined;
		});

		// GamePass купили в сессии
		lifecycle.connect(MarketplaceService.PromptGamePassPurchaseFinished, (player, assetId, wasPurchased) => {
			if (!wasPurchased) return;
			const def = gamePassByAssetId(assetId);
			if (!def) return;
			if (ensurePassRecord(player, def.Id, 0)) {
				Network.fireClient("ShopPurchaseResult", player, true, def.Name + " unlocked!");
			}
		});

        lifecycle.add(PlayerService.SessionReady.connect((player) => syncGamePasses(player)));
	},

	Destroy() {
		lifecycle.dispose();
		lifecycle = new Connector();
	},
};
