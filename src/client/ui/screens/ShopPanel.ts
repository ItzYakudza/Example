
import { cleanup, create, source } from "@rbxts/vide";
import { PurchaseController } from "client/controllers/PurchaseController";
import { Network } from "shared/network/Network";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { GEM_SHOP_EGGS } from "shared/config/GemShop";
import { DEVELOPER_PRODUCTS, GAME_PASSES } from "shared/config/Monetization";
import { formatCompact, formatGrouped } from "shared/utils/FormatNumber";

type ShopTab = "Gems" | "Passes" | "Products";

const CARD_BG = Color3.fromRGB(34, 39, 76);
const CARD_STROKE = Color3.fromRGB(17, 20, 43);

function offerCard(
	name: string,
	description: string,
	price: () => string,
	buttonText: () => string,
	buttonColor: Color3,
	disabled: () => boolean,
	onBuy: () => void,
	order: number,
	showPrice = true,
): Frame {
	return create("Frame")({
		Name: name + "Card",
		BackgroundColor3: CARD_BG,
		BorderSizePixel: 0,
		LayoutOrder: order,

		[0]: create("UICorner")({
			CornerRadius: new UDim(0, 16),
		}),

		[1]: create("UIStroke")({
			Color: CARD_STROKE,
			Thickness: 4,
		}),

		[2]: create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, -20, 0, 42),
			Position: UDim2.fromOffset(10, 10),
			BackgroundTransparency: 1,
			Text: name,
			TextSize: 26,
			TextWrapped: true,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),

			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: 3,
			}),
		}),

		[3]: create("TextLabel")({
			Name: "Description",
			Size: new UDim2(1, -24, 0, 58),
			Position: UDim2.fromOffset(12, 58),
			BackgroundTransparency: 1,
			Text: description,
			TextSize: 17,
			TextWrapped: true,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(205, 211, 240),
		}),

		[4]: create("TextLabel")({
			Name: "Price",
			Size: new UDim2(1, -20, 0, 38),
			Position: UDim2.fromOffset(10, 119),
			BackgroundTransparency: 1,
			Text: price,
			TextSize: 30,
			Visible: showPrice,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 225, 125),

			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: 3,
			}),
		}),

		[5]: SimButton({
			name: "Purchase",
			text: buttonText,
			size: new UDim2(1, -24, 0, 48),
			position: UDim2.fromOffset(12, 158),
			color: buttonColor,
			textSize: 25,
			disabled,
			onClick: onBuy,
		}),
	});
}

/** Unified storefront: gems, permanent passes and repeatable Robux products. */
export function ShopPanel() {
	const open = UiStore.isOpen("shop");
	const tab = source<ShopTab>("Gems");
	const status = source("Choose an offer.");
	const statusColor = source(Color3.fromRGB(205, 215, 245));

	const gems = PlayerDataStore.getWhen<number>(open, ["Gems"]);
	const pets = PlayerDataStore.getWhen<Array<{ Id: string }>>(open, ["Pets"]);
	const passes = PlayerDataStore.getWhen<Record<string, { Owned: boolean }>>(open, ["GamePasses"]);

	const passPrices = {
		AutoClicker: source<number | undefined>(undefined),
		AutoRebirth: source<number | undefined>(undefined),
	};

	const productPrices = {
		Gems100: source<number | undefined>(undefined),
		Gems500: source<number | undefined>(undefined),
	};

	PurchaseController.getGamePassPrice("AutoClicker", price => {
		passPrices.AutoClicker(price);
	});

	PurchaseController.getGamePassPrice("AutoRebirth", price => {
		passPrices.AutoRebirth(price);
	});

	PurchaseController.getProductPrice("Gems100", price => {
		productPrices.Gems100(price);
	});

	PurchaseController.getProductPrice("Gems500", price => {
		productPrices.Gems500(price);
	});

	const robuxPrice = (price: number | undefined) =>
		price !== undefined
			? Theme.symbols.robux + formatGrouped(price)
			: "-";

	const receiptConnection = Network.onClient("ShopPurchaseResult", (success, message) => {
		status(message);
		statusColor(
			success
				? Color3.fromRGB(115, 245, 145)
				: Color3.fromRGB(255, 125, 125),
		);
	});

	cleanup(() => receiptConnection.Disconnect());

	const tabButton = (id: ShopTab, order: number) =>
		SimButton({
			name: id + "Tab",
			text:
				id === "Passes"
					? "GAME PASSES"
					: id === "Products"
						? "ROBUX PRODUCTS"
						: "GEM SHOP",
			size: UDim2.fromOffset(250, 48),
			layoutOrder: order,
			color: () =>
				tab() === id
					? Color3.fromRGB(85, 145, 235)
					: Color3.fromRGB(65, 75, 120),
			textSize: 20,

			onClick: () => {
				tab(id);

				status(
					id === "Gems"
						? "Spend gems on pet eggs."
						: id === "Passes"
							? "Permanent perks stay on your account."
							: "Robux products can be purchased more than once.",
				);

				statusColor(Color3.fromRGB(205, 215, 245));
			},
		});

	const gemCards: Instance[] = [];

	for (let i = 0; i < GEM_SHOP_EGGS.size(); i++) {
		const offer = GEM_SHOP_EGGS[i];

		gemCards.push(
			offerCard(
				offer.Name,
				offer.Description + "\nRandom pet • added to your inventory",
				() => formatCompact(offer.Price) + " GEMS",
				() => "BUY • " + formatCompact(offer.Price) + " GEMS",
				Color3.fromRGB(65, 180, 125),

				() =>
					(gems() ?? 0) < offer.Price ||
					(pets()?.size() ?? 0) >= 200,

				() => {
					status("Purchasing " + offer.Name + "...");
					statusColor(Color3.fromRGB(255, 225, 125));
					Network.fireServer("BuyGemEgg", offer.Id);
				},

				i + 1,
			),
		);
	}

	const passCards: Instance[] = [
		offerCard(
			GAME_PASSES.AutoClicker.Name,
			GAME_PASSES.AutoClicker.Description,

			() => GAME_PASSES.AutoClicker.AssetId > 0 ? robuxPrice(passPrices.AutoClicker()) : "-",

			() =>
				passes()?.AutoClicker?.Owned
					? "OWNED"
					: passPrices.AutoClicker() !== undefined
						? robuxPrice(passPrices.AutoClicker())
						: "-",

			Color3.fromRGB(65, 155, 225),

			() => passes()?.AutoClicker?.Owned !== true && (GAME_PASSES.AutoClicker.AssetId <= 0 || passPrices.AutoClicker() === undefined),

			() => PurchaseController.promptGamePass("AutoClicker"),
			1,
			false,
		),

		offerCard(
			GAME_PASSES.AutoRebirth.Name,
			GAME_PASSES.AutoRebirth.Description,

			() => GAME_PASSES.AutoRebirth.AssetId > 0 ? robuxPrice(passPrices.AutoRebirth()) : "-",

			() =>
				passes()?.AutoRebirth?.Owned
					? "OWNED"
					: passPrices.AutoRebirth() !== undefined
						? robuxPrice(passPrices.AutoRebirth())
						: "-",

			Color3.fromRGB(65, 155, 225),

			() => passes()?.AutoRebirth?.Owned !== true && (GAME_PASSES.AutoRebirth.AssetId <= 0 || passPrices.AutoRebirth() === undefined),

			() => PurchaseController.promptGamePass("AutoRebirth"),
			2,
			false,
		),
	];

	const productCards: Instance[] = [
		offerCard(
			DEVELOPER_PRODUCTS.Gems100.Name,
			"A small gem pack. Useful for upgrades and pet eggs.",

			() =>
				DEVELOPER_PRODUCTS.Gems100.ProductId > 0
					? robuxPrice(productPrices.Gems100())
					: "-",

			() =>
				DEVELOPER_PRODUCTS.Gems100.ProductId <= 0
					? "-"
					: productPrices.Gems100() !== undefined
						? robuxPrice(productPrices.Gems100())
						: "-",

			Color3.fromRGB(105, 115, 205),

			() => DEVELOPER_PRODUCTS.Gems100.ProductId <= 0 || productPrices.Gems100() === undefined,

			() => PurchaseController.promptProduct("Gems100"),
			1,
			false,
		),

		offerCard(
			DEVELOPER_PRODUCTS.Gems500.Name,
			"A bigger gem pack for faster progression.",

			() =>
				DEVELOPER_PRODUCTS.Gems500.ProductId > 0
					? robuxPrice(productPrices.Gems500())
					: "-",

			() =>
				DEVELOPER_PRODUCTS.Gems500.ProductId <= 0
					? "-"
					: productPrices.Gems500() !== undefined
						? robuxPrice(productPrices.Gems500())
						: "-",

			Color3.fromRGB(105, 115, 205),

			() => DEVELOPER_PRODUCTS.Gems500.ProductId <= 0 || productPrices.Gems500() === undefined,

			() => PurchaseController.promptProduct("Gems500"),
			2,
			false,
		),
	];

	const makeGrid = (name: string, cards: Instance[]) =>
		create("Frame")({
			Name: name,
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,

			Visible: () =>
				tab() ===
				(name === "GemOffers"
					? "Gems"
					: name === "PassOffers"
						? "Passes"
						: "Products"),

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
		visible: open,
		onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("shop"),

		children: [
			create("Frame")({
				Name: "Tabs",
				Size: new UDim2(1, 0, 0, 48),
				LayoutOrder: 1,
				BackgroundTransparency: 1,

				[0]: create("UIListLayout")({
					FillDirection: Enum.FillDirection.Horizontal,
					Padding: new UDim(0, 12),
					HorizontalAlignment: Enum.HorizontalAlignment.Center,
					VerticalAlignment: Enum.VerticalAlignment.Center,
				}),

				[1]: tabButton("Gems", 1),
				[2]: tabButton("Passes", 2),
				[3]: tabButton("Products", 3),
			}),

			create("TextLabel")({
				Name: "Wallet",
				Size: new UDim2(1, 0, 0, 30),
				LayoutOrder: 2,
				BackgroundTransparency: 1,
				Text: () =>
					"YOUR BALANCE  •  " +
					formatCompact(gems() ?? 0) +
					" GEMS",
				TextSize: 21,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(120, 225, 255),

				[0]: create("UIStroke")({
					Color: Theme.colors.textOutline,
					Thickness: 3,
				}),
			}),

			create("TextLabel")({
				Name: "Status",
				Size: new UDim2(1, 0, 0, 30),
				LayoutOrder: 3,
				BackgroundTransparency: 1,
				Text: status,
				TextSize: 18,
				FontFace: Theme.fonts.bold,
				TextColor3: statusColor,
			}),

			create("ScrollingFrame")({
				Name: "Offers",
				Size: new UDim2(1, 0, 0, 470),
				LayoutOrder: 4,
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				ScrollBarThickness: 8,
				ScrollBarImageColor3: Color3.fromRGB(130, 145, 205),
				CanvasSize: UDim2.fromScale(0, 0),
				AutomaticCanvasSize: Enum.AutomaticSize.Y,
				ScrollingDirection: Enum.ScrollingDirection.Y,

				[0]: makeGrid("GemOffers", gemCards),
				[1]: makeGrid("PassOffers", passCards),
				[2]: makeGrid("ProductOffers", productCards),
			}),
		],
	});
}
