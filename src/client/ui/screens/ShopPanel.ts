import { cleanup, create, source } from "@rbxts/vide";
import { PurchaseController } from "client/controllers/PurchaseController";
import { Network } from "shared/network/Network";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { Assets } from "client/ui/theme/Assets";
import {
	AUTO_HATCH_GROUP_ID,
	DEVELOPER_PRODUCT_IDS,
	DEVELOPER_PRODUCTS,
	GAME_PASS_IDS,
	GAME_PASSES,
	getGemPackAmount,
} from "shared/config/Monetization";
import type { GamePassId, ProductId } from "shared/config/Monetization";
import { formatCompact, formatGrouped } from "shared/utils/FormatNumber";

type ShopTab = "Passes" | "Gems" | "Extras";

const CARD_BG = Color3.fromRGB(34, 39, 76);
const CARD_STROKE = Theme.colors.outline;

function offerCard(
	name: string,
	description: string | (() => string),
	price: () => string,
	buttonText: () => string,
	buttonColor: Color3,
	disabled: () => boolean,
	onBuy: () => void,
	order: number,
	showPrice = true,
	image?: () => string | undefined,
): Frame {
	return create("Frame")({
		Name: name + "Card",
		BackgroundColor3: CARD_BG,
		BorderSizePixel: 0,
		LayoutOrder: order,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cardCorner) }),
		[1]: create("UIStroke")({ Color: CARD_STROKE, Thickness: Theme.sizes.strokeStrong }),
		[2]: create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, -20, 0, 42),
			Position: UDim2.fromOffset(10, 8),
			BackgroundTransparency: 1,
			Text: name,
			TextSize: 24,
			TextWrapped: true,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 3 }),
		}),
		[3]: create("ImageLabel")({
			Name: "OfferImage",
			Size: UDim2.fromOffset(72, 72),
			Position: UDim2.fromOffset(12, 57),
			BackgroundColor3: Color3.fromRGB(25, 29, 59),
			BorderSizePixel: 0,
			Image: () => image?.() ?? "",
			Visible: () => image?.() !== undefined && image?.() !== "",
			ScaleType: Enum.ScaleType.Fit,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
			[1]: create("UIStroke")({ Color: CARD_STROKE, Thickness: 2 }),
		}),
		[4]: create("TextLabel")({
			Name: "Description",
			Size: () => image?.() ? new UDim2(1, -98, 0, 72) : new UDim2(1, -24, 0, 72),
			Position: () => image?.() ? UDim2.fromOffset(92, 57) : UDim2.fromOffset(12, 57),
			BackgroundTransparency: 1,
			Text: description,
			TextSize: 16,
			TextWrapped: true,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextYAlignment: Enum.TextYAlignment.Center,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(205, 211, 240),
		}),
		[5]: create("TextLabel")({
			Name: "Price",
			Size: new UDim2(1, -20, 0, 32),
			Position: UDim2.fromOffset(10, 130),
			BackgroundTransparency: 1,
			Text: price,
			TextSize: 25,
			Visible: showPrice,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 225, 125),
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 3 }),
		}),
		[6]: SimButton({
			name: "Purchase",
			text: buttonText,
			size: new UDim2(1, -24, 0, 46),
			position: new UDim2(0.5, 0, 1, -8),
			anchorPoint: new Vector2(0.5, 1),
			color: buttonColor,
			textSize: 22,
			disabled,
			onClick: onBuy,
		}),
	});
}

function isOwned(record: { Owned?: boolean; Awarded?: boolean; GiftedBy?: number } | undefined): boolean {
	return record?.Owned === true || record?.Awarded === true || (record?.GiftedBy ?? 0) > 0;
}

/** One storefront for permanent passes, Gem Packs and repeatable utility products. */
export function ShopPanel() {
	const open = UiStore.isOpen("shop");
	const tab = source<ShopTab>("Passes");
	const status = source("Choose an offer.");
	const statusColor = source(Color3.fromRGB(205, 215, 245));

	const gems = PlayerDataStore.getWhen<number>(open, ["Gems"]);
	const rebirths = PlayerDataStore.getWhen<number>(open, ["Rebirths"]);
	const passes = PlayerDataStore.getWhen<Record<string, { Owned: boolean; Awarded?: boolean; GiftedBy?: number }>>(open, ["GamePasses"]);

	const passPrices = new Map<GamePassId, ReturnType<typeof source<number | undefined>>>();
	const passImages = new Map<GamePassId, ReturnType<typeof source<string | undefined>>>();
	for (const id of GAME_PASS_IDS) {
		const price = source<number | undefined>(undefined);
		const image = source<string | undefined>(undefined);
		passPrices.set(id, price);
		passImages.set(id, image);
		PurchaseController.getGamePassPrice(id, value => price(value));
		PurchaseController.getGamePassImage(id, value => image(value));
	}

	const productPrices = new Map<ProductId, ReturnType<typeof source<number | undefined>>>();
	const productImages = new Map<ProductId, ReturnType<typeof source<string | undefined>>>();
	for (const id of DEVELOPER_PRODUCT_IDS) {
		const price = source<number | undefined>(undefined);
		const image = source<string | undefined>(undefined);
		productPrices.set(id, price);
		productImages.set(id, image);
		PurchaseController.getProductPrice(id, value => price(value));
		PurchaseController.getProductImage(id, value => image(value));
	}

	const robuxPrice = (price: number | undefined) =>
		price !== undefined ? Theme.symbols.robux + " " + formatGrouped(price) : "-";

	const receiptConnection = NetworkReceiptConnection(status, statusColor);
	cleanup(() => receiptConnection.Disconnect());

	const tabButton = (id: ShopTab, order: number) =>
		SimButton({
			name: id + "Tab",
			text: id === "Passes" ? "GAME PASSES" : id === "Gems" ? "GEM PACKS" : "EXTRAS",
			size: UDim2.fromOffset(250, 48),
			layoutOrder: order,
			color: () => tab() === id ? Color3.fromRGB(85, 145, 235) : Color3.fromRGB(65, 75, 120),
			textSize: 20,
			onClick: () => {
				tab(id);
				status(id === "Passes" ? "Permanent perks and the free group unlock."
					: id === "Gems" ? "Choose a Gem Pack."
					: "One-time gameplay convenience products.");
				statusColor(Color3.fromRGB(205, 215, 245));
			},
		});

	const passCards: Instance[] = [];
	for (let index = 0; index < GAME_PASS_IDS.size(); index++) {
		const id = GAME_PASS_IDS[index];
		const definition = GAME_PASSES[id];
		const price = passPrices.get(id)!;
		const image = passImages.get(id)!;
		passCards.push(offerCard(
			definition.Name,
			definition.Description,
			() => robuxPrice(price()),
			() => isOwned(passes()?.[id]) ? "OWNED" : "BUY",
			Color3.fromRGB(65, 155, 225),
			() => isOwned(passes()?.[id]) || definition.AssetId <= 0 || price() === undefined,
			() => PurchaseController.promptGamePass(id),
			index + 1,
			true,
			() => image(),
		));
	}

	passCards.push(offerCard(
		"Auto Hatch (Group)",
		"Join the game's Roblox group to unlock automatic egg hatching. Membership is verified by the server.",
		() => "FREE",
		() => "JOIN GROUP",
		Color3.fromRGB(65, 180, 125),
		() => AUTO_HATCH_GROUP_ID <= 0,
		() => PurchaseController.promptAutoHatchGroup(),
		GAME_PASS_IDS.size() + 1,
		true,
	));

	const gemCards: Instance[] = [];
	for (let index = 0; index < 6; index++) {
		const id = DEVELOPER_PRODUCT_IDS[index];
		const definition = DEVELOPER_PRODUCTS[id];
		const price = productPrices.get(id)!;
		gemCards.push(offerCard(
			definition.Name,
			() => formatCompact(getGemPackAmount(id, rebirths() ?? 0)) + " Gems",
			() => robuxPrice(price()),
			() => "BUY",
			Color3.fromRGB(105, 115, 205),
			() => definition.ProductId <= 0 || price() === undefined,
			() => PurchaseController.promptProduct(id),
			index + 1,
			true,
			() => Assets.gem,
		));
	}

	const skipQuestId: ProductId = "SkipQuest";
	const skipQuest = DEVELOPER_PRODUCTS[skipQuestId];
	const skipQuestPrice = productPrices.get(skipQuestId)!;
	const skipQuestImage = productImages.get(skipQuestId)!;
	const extraCards: Instance[] = [
		offerCard(
			skipQuest.Name,
			skipQuest.Description,
			() => robuxPrice(skipQuestPrice()),
			() => "BUY",
			Color3.fromRGB(150, 115, 220),
			() => skipQuest.ProductId <= 0 || skipQuestPrice() === undefined,
			() => PurchaseController.promptProduct(skipQuestId),
			1,
			true,
			() => skipQuestImage(),
		),
	];

	const makeGrid = (name: string, visibleTab: ShopTab, cards: Instance[]) =>
		create("Frame")({
			Name: name,
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Visible: () => tab() === visibleTab,
			[0]: create("UIGridLayout")({
				CellSize: UDim2.fromOffset(270, 218),
				CellPadding: UDim2.fromOffset(14, 14),
				SortOrder: Enum.SortOrder.LayoutOrder,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
			}),
			...cards.reduce((children, card, index) => {
				children[index + 1] = card;
				return children;
			}, {} as Record<number, Instance>),
		});

	return Window({
		name: "ShopPanel",
		title: "SHOP",
		size: UDim2.fromOffset(960, 740),
		isFully: true,
		visible: open,
		onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("shop"),
		children: [
			create("Frame")({
				Name: "Tabs",
				Size: new UDim2(1, 0, 0, 48),
				Position: UDim2.fromOffset(0, 0),
				BackgroundTransparency: 1,
				[0]: create("UIListLayout")({
					FillDirection: Enum.FillDirection.Horizontal,
					Padding: new UDim(0, 12),
					HorizontalAlignment: Enum.HorizontalAlignment.Center,
					VerticalAlignment: Enum.VerticalAlignment.Center,
				}),
				[1]: tabButton("Passes", 1),
				[2]: tabButton("Gems", 2),
				[3]: tabButton("Extras", 3),
			}),
			create("TextLabel")({
				Name: "Wallet",
				Size: new UDim2(1, 0, 0, 30),
				Position: UDim2.fromOffset(0, 60),
				BackgroundTransparency: 1,
				Text: () => "YOUR BALANCE  •  " + formatCompact(gems() ?? 0) + " GEMS",
				TextSize: 21,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(120, 225, 255),
				[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 3 }),
			}),
			create("TextLabel")({
				Name: "Status",
				Size: new UDim2(1, 0, 0, 30),
				Position: UDim2.fromOffset(0, 102),
				BackgroundTransparency: 1,
				Text: status,
				TextSize: 18,
				FontFace: Theme.fonts.bold,
				TextColor3: statusColor,
			}),
			create("ScrollingFrame")({
				Name: "Offers",
				Size: new UDim2(1, 0, 0, 470),
				Position: UDim2.fromOffset(0, 144),
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				ScrollBarThickness: 8,
				ScrollBarImageColor3: Color3.fromRGB(130, 145, 205),
				CanvasSize: UDim2.fromScale(0, 0),
				AutomaticCanvasSize: Enum.AutomaticSize.Y,
				ScrollingDirection: Enum.ScrollingDirection.Y,
				[0]: makeGrid("PassOffers", "Passes", passCards),
				[1]: makeGrid("GemOffers", "Gems", gemCards),
				[2]: makeGrid("ExtraOffers", "Extras", extraCards),
			}),
		],
	});
}

function NetworkReceiptConnection(
	status: ReturnType<typeof source<string>>,
	statusColor: ReturnType<typeof source<Color3>>,
) {
	return Network.onClient("ShopPurchaseResult", (success, message) => {
		status(message);
		statusColor(success ? Color3.fromRGB(115, 245, 145) : Color3.fromRGB(255, 125, 125));
	});
}
