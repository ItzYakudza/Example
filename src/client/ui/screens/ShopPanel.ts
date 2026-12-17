import { cleanup, create, source } from "@rbxts/vide";
import { PurchaseController } from "client/controllers/PurchaseController";
import { Network } from "shared/network/Network";
import { FeatureButton } from "client/ui/components/FeatureButton";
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

type ShopTab = "Featured" | "Passes" | "Gems";
type OwnedRecord = { Owned?: boolean; Awarded?: boolean; GiftedBy?: number };

const COLORS = {
	wine: Color3.fromRGB(65, 8, 29),
	wineDark: Color3.fromRGB(39, 5, 20),
	wineStroke: Color3.fromRGB(31, 4, 17),
	section: Color3.fromRGB(249, 252, 255),
	sectionText: Color3.fromRGB(103, 19, 47),
	cardStroke: Color3.fromRGB(22, 23, 38),
	white: Color3.fromRGB(255, 255, 255),
	greenStroke: Color3.fromRGB(23, 70, 18),
};

const CARD_HEIGHT = 238;
const CARD_GAP = 12;
const SECTION_HEADER_HEIGHT = 58;
const CARD_BLUE = new ColorSequence([
	new ColorSequenceKeypoint(0, Color3.fromRGB(100, 226, 255)),
	new ColorSequenceKeypoint(1, Color3.fromRGB(30, 153, 222)),
]);
const CARD_PURPLE = new ColorSequence([
	new ColorSequenceKeypoint(0, Color3.fromRGB(235, 119, 255)),
	new ColorSequenceKeypoint(1, Color3.fromRGB(116, 50, 220)),
]);
const CARD_GOLD = new ColorSequence([
	new ColorSequenceKeypoint(0, Color3.fromRGB(255, 221, 110)),
	new ColorSequenceKeypoint(1, Color3.fromRGB(237, 135, 35)),
]);
const CARD_CYAN = new ColorSequence([
	new ColorSequenceKeypoint(0, Color3.fromRGB(127, 245, 239)),
	new ColorSequenceKeypoint(1, Color3.fromRGB(28, 166, 192)),
]);
const HERO_GRADIENT = new ColorSequence([
	new ColorSequenceKeypoint(0, Color3.fromRGB(255, 92, 111)),
	new ColorSequenceKeypoint(0.55, Color3.fromRGB(255, 125, 68)),
	new ColorSequenceKeypoint(1, Color3.fromRGB(255, 193, 47)),
]);

function isOwned(record: OwnedRecord | undefined): boolean {
	return record?.Owned === true || record?.Awarded === true || (record?.GiftedBy ?? 0) > 0;
}

function robuxPrice(price: number | undefined): string {
	return price !== undefined ? Theme.symbols.robux + " " + formatGrouped(price) : "LOADING";
}

function outlinedText(color = COLORS.wineStroke, thickness = 3): UIStroke {
	return create("UIStroke")({
		Color: color,
		Thickness: thickness,
		LineJoinMode: Enum.LineJoinMode.Bevel,
	});
}

interface OfferCardProps {
	name: string;
	description: string | (() => string);
	image: () => string | undefined;
	gradient: ColorSequence;
	buttonText: () => string;
	disabled: () => boolean;
	onBuy: () => void;
	badge?: string;
}

function offerCard(props: OfferCardProps): Frame {
	return create("Frame")({
		Name: props.name.gsub("[^%w]", "")[0] + "Card",
		BackgroundColor3: COLORS.white,
		BorderSizePixel: 0,
		ClipsDescendants: true,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 20) }),
		[1]: create("UIStroke")({ Color: COLORS.cardStroke, Thickness: 3 }),
		[2]: create("UIGradient")({ Color: props.gradient, Rotation: 90 }),
		[3]: create("Frame")({
			Name: "IconBack",
			Size: UDim2.fromOffset(78, 78),
			Position: new UDim2(0.5, 0, 0, 12),
			AnchorPoint: new Vector2(0.5, 0),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BackgroundTransparency: 0.1,
			BorderSizePixel: 0,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({ Color: Color3.fromRGB(255, 255, 255), Thickness: 2 }),
			[2]: create("ImageLabel")({
				Name: "OfferImage",
				Size: UDim2.fromScale(0.86, 0.86),
				Position: UDim2.fromScale(0.5, 0.5),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Image: () => props.image() ?? "",
				ScaleType: Enum.ScaleType.Fit,
			}),
		}),
		...(props.badge !== undefined ? {
			[4]: create("TextLabel")({
				Name: "Badge",
				Size: UDim2.fromOffset(112, 24),
				Position: UDim2.fromOffset(8, 8),
				BackgroundColor3: Color3.fromRGB(255, 48, 101),
				BorderSizePixel: 0,
				Text: props.badge,
				TextSize: 12,
				FontFace: Theme.fonts.display,
				TextColor3: COLORS.white,
				[0]: create("UICorner")({ CornerRadius: new UDim(0, 9) }),
				[1]: outlinedText(COLORS.wineStroke, 2),
			}),
		} : {}),
		[5]: create("TextLabel")({
			Name: "OfferTitle",
			Size: new UDim2(1, -16, 0, 30),
			Position: UDim2.fromOffset(8, 94),
			BackgroundTransparency: 1,
			Text: props.name,
			TextSize: 22,
			TextTruncate: Enum.TextTruncate.AtEnd,
			FontFace: Theme.fonts.display,
			TextColor3: COLORS.white,
			[0]: outlinedText(COLORS.wineStroke, 3),
		}),
		[6]: create("TextLabel")({
			Name: "Description",
			Size: new UDim2(1, -20, 0, 42),
			Position: UDim2.fromOffset(10, 124),
			BackgroundTransparency: 1,
			Text: props.description,
			TextSize: 15,
			TextWrapped: true,
			FontFace: Theme.fonts.bold,
			TextColor3: COLORS.white,
			[0]: outlinedText(COLORS.wineStroke, 2.5),
		}),
		[7]: FeatureButton({
			name: "Purchase",
			text: props.buttonText,
			size: new UDim2(1, -20, 0, 44),
			position: new UDim2(0.5, 0, 1, -9),
			anchorPoint: new Vector2(0.5, 1),
			gradient: Theme.gradients.green,
			outlineColor: COLORS.greenStroke,
			outlineThickness: 3,
			cornerRadius: 13,
			textSize: 22,
			disabled: props.disabled,
			onClick: props.onBuy,
		}),
	});
}

function section(name: string, subtitle: string, cards: Instance[]): Frame {
	const rows = math.max(1, math.ceil(cards.size() / 4));
	const gridHeight = rows * CARD_HEIGHT + (rows - 1) * CARD_GAP;
	const sectionHeight = SECTION_HEADER_HEIGHT + gridHeight + 20;
	const gridChildren: Record<number, Instance> = {
		0: create("UIGridLayout")({
			CellSize: new UDim2(0.25, -9, 0, CARD_HEIGHT),
			CellPadding: UDim2.fromOffset(CARD_GAP, CARD_GAP),
			FillDirection: Enum.FillDirection.Horizontal,
			FillDirectionMaxCells: 4,
			SortOrder: Enum.SortOrder.LayoutOrder,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			VerticalAlignment: Enum.VerticalAlignment.Top,
		}),
	};
	for (let index = 0; index < cards.size(); index++) gridChildren[index + 1] = cards[index];

	return create("Frame")({
		Name: name.gsub("[^%w]", "")[0] + "Section",
		Size: new UDim2(1, 0, 0, sectionHeight),
		BackgroundColor3: COLORS.section,
		BorderSizePixel: 0,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 22) }),
		[1]: create("UIStroke")({ Color: COLORS.wine, Thickness: 3 }),
		[2]: create("UIGradient")({
			Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(232, 247, 255)),
			Rotation: 90,
		}),
		[3]: create("TextLabel")({
			Name: "SectionTitle",
			Size: new UDim2(0.62, -18, 0, 42),
			Position: UDim2.fromOffset(18, 8),
			BackgroundTransparency: 1,
			Text: name,
			TextSize: 30,
			FontFace: Theme.fonts.display,
			TextColor3: COLORS.sectionText,
			TextXAlignment: Enum.TextXAlignment.Left,
			[0]: outlinedText(Color3.fromRGB(255, 255, 255), 1.5),
		}),
		[4]: create("TextLabel")({
			Name: "SectionSubtitle",
			Size: new UDim2(0.36, -18, 0, 36),
			Position: new UDim2(1, -18, 0, 10),
			AnchorPoint: new Vector2(1, 0),
			BackgroundTransparency: 1,
			Text: subtitle,
			TextSize: 16,
			FontFace: Theme.fonts.bold,
			TextColor3: COLORS.sectionText,
			TextXAlignment: Enum.TextXAlignment.Right,
		}),
		[5]: create("Frame")({
			Name: "Cards",
			Size: new UDim2(1, -28, 0, gridHeight),
			Position: UDim2.fromOffset(14, SECTION_HEADER_HEIGHT),
			BackgroundTransparency: 1,
			...gridChildren,
		}),
	});
}

function page(name: string, visible: () => boolean, children: Instance[]): ScrollingFrame {
	const pageChildren: Record<number, Instance> = {
		0: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Vertical,
			SortOrder: Enum.SortOrder.LayoutOrder,
			Padding: new UDim(0, 16),
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
		}),
		1: create("UIPadding")({
			PaddingLeft: new UDim(0, 2),
			PaddingRight: new UDim(0, 10),
			PaddingBottom: new UDim(0, 22),
		}),
	};
	for (let index = 0; index < children.size(); index++) pageChildren[index + 2] = children[index];

	return create("ScrollingFrame")({
		Name: name,
		Size: new UDim2(1, 0, 1, -104),
		Position: UDim2.fromOffset(0, 104),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Visible: visible,
		CanvasSize: UDim2.fromScale(0, 0),
		AutomaticCanvasSize: Enum.AutomaticSize.Y,
		ScrollingDirection: Enum.ScrollingDirection.Y,
		ScrollBarThickness: 7,
		ScrollBarImageColor3: Color3.fromRGB(117, 207, 240),
		ScrollBarImageTransparency: 0.08,
		...pageChildren,
	});
}

/** One storefront: Featured, permanent Game Passes and purchasable Gem Packs. */
export function ShopPanel() {
	const open = UiStore.isOpen("shop");
	const tab = source<ShopTab>("Featured");
	const status = source("Choose an offer.");
	const statusColor = source(Color3.fromRGB(255, 255, 255));

	const gems = PlayerDataStore.getWhen<number>(open, ["Gems"]);
	const rebirths = PlayerDataStore.getWhen<number>(open, ["Rebirths"]);
	const passes = PlayerDataStore.getWhen<Record<string, OwnedRecord>>(open, ["GamePasses"]);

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

	const priceText = (price: () => number | undefined) => () => robuxPrice(price());
	const passOwned = (id: GamePassId) => () => isOwned(passes()?.[id]);
	const passOwnedCount = () => {
		let count = 0;
		for (const id of GAME_PASS_IDS) if (isOwned(passes()?.[id])) count++;
		return count;
	};

	const receiptConnection = Network.onClient("ShopPurchaseResult", (success, message) => {
		status(message);
		statusColor(success ? Color3.fromRGB(125, 255, 150) : Color3.fromRGB(255, 150, 155));
	});
	cleanup(() => receiptConnection.Disconnect());

	const createPassCard = (id: GamePassId, gradient: ColorSequence = CARD_BLUE) => {
		const definition = GAME_PASSES[id];
		const price = passPrices.get(id)!;
		const owned = passOwned(id);
		return offerCard({
			name: definition.Name,
			description: definition.Description,
			image: () => passImages.get(id)?.() ?? Assets.shop,
			gradient,
			buttonText: () => owned() ? "OWNED" : priceText(price)(),
			disabled: () => owned() || definition.AssetId <= 0 || price() === undefined,
			onBuy: () => PurchaseController.promptGamePass(id),
		});
	};

	const createGemCard = (id: ProductId, gradient: ColorSequence = CARD_PURPLE) => {
		const definition = DEVELOPER_PRODUCTS[id];
		const price = productPrices.get(id)!;
		return offerCard({
			name: definition.Name,
			description: () => "+" + formatCompact(getGemPackAmount(id, rebirths() ?? 0)) + " Gems",
			image: () => productImages.get(id)?.() ?? Assets.gem,
			gradient,
			buttonText: priceText(price),
			disabled: () => definition.ProductId <= 0 || price() === undefined,
			onBuy: () => PurchaseController.promptProduct(id),
			badge: id === "GemPack6" ? "BEST VALUE" : undefined,
		});
	};

	const createGroupCard = () => offerCard({
		name: "Auto Hatch",
		description: "Join our Roblox group to unlock automatic egg hatching for free.",
		image: () => Assets.eggOpener,
		gradient: CARD_CYAN,
		buttonText: () => AUTO_HATCH_GROUP_ID > 0 ? "JOIN GROUP  ·  FREE" : "GROUP NOT SET",
		disabled: () => AUTO_HATCH_GROUP_ID <= 0,
		onBuy: () => PurchaseController.promptAutoHatchGroup(),
		badge: "FREE PERK",
	});

	const skipQuestId: ProductId = "SkipQuest";
	const skipQuest = DEVELOPER_PRODUCTS[skipQuestId];
	const skipQuestPrice = productPrices.get(skipQuestId)!;
	const createSkipQuestCard = () => offerCard({
		name: skipQuest.Name,
		description: skipQuest.Description,
		image: () => productImages.get(skipQuestId)?.() ?? Assets.quests,
		gradient: CARD_GOLD,
		buttonText: priceText(skipQuestPrice),
		disabled: () => skipQuest.ProductId <= 0 || skipQuestPrice() === undefined,
		onBuy: () => PurchaseController.promptProduct(skipQuestId),
	});

	const heroPrice = passPrices.get("VIP")!;
	const heroImage = passImages.get("VIP")!;
	const hero = create("Frame")({
		Name: "FeaturedVIPBanner",
		Size: new UDim2(1, 0, 0, 266),
		BackgroundColor3: Color3.fromRGB(255, 125, 70),
		BorderSizePixel: 0,
		ClipsDescendants: true,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 26) }),
		[1]: create("UIStroke")({ Color: COLORS.wine, Thickness: 4 }),
		[2]: create("UIGradient")({ Color: HERO_GRADIENT, Rotation: 0 }),
		[3]: create("TextLabel")({
			Name: "SpecialOffer",
			Size: UDim2.fromOffset(190, 30),
			Position: UDim2.fromOffset(24, 20),
			BackgroundColor3: Color3.fromRGB(244, 30, 108),
			BorderSizePixel: 0,
			Text: "PERMANENT BONUS",
			TextSize: 16,
			FontFace: Theme.fonts.display,
			TextColor3: COLORS.white,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
			[1]: outlinedText(COLORS.wineStroke, 2.5),
		}),
		[4]: create("TextLabel")({
			Name: "HeroTitle",
			Size: new UDim2(0.58, -30, 0, 66),
			Position: UDim2.fromOffset(24, 57),
			BackgroundTransparency: 1,
			Text: "VIP BOOST!",
			TextSize: 52,
			FontFace: Theme.fonts.display,
			TextColor3: COLORS.white,
			TextXAlignment: Enum.TextXAlignment.Left,
			[0]: outlinedText(COLORS.wineStroke, 4),
		}),
		[5]: create("TextLabel")({
			Name: "HeroDescription",
			Size: new UDim2(0.58, -30, 0, 54),
			Position: UDim2.fromOffset(26, 124),
			BackgroundTransparency: 1,
			Text: "Earn 10% more Clicks and Gems from gameplay rewards.",
			TextSize: 22,
			TextWrapped: true,
			FontFace: Theme.fonts.bold,
			TextColor3: COLORS.white,
			TextXAlignment: Enum.TextXAlignment.Left,
			[0]: outlinedText(COLORS.wineStroke, 2.5),
		}),
		[6]: create("TextLabel")({
			Name: "HeroFootnote",
			Size: new UDim2(0.55, -30, 0, 22),
			Position: UDim2.fromOffset(26, 180),
			BackgroundTransparency: 1,
			Text: "ONE-TIME PURCHASE  ·  KEEP IT FOREVER",
			TextSize: 14,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 250, 225),
			TextXAlignment: Enum.TextXAlignment.Left,
			[0]: outlinedText(COLORS.wineStroke, 2),
		}),
		[7]: FeatureButton({
			name: "BuyVIP",
			text: () => "BUY VIP  ·  " + robuxPrice(heroPrice()),
			size: UDim2.fromOffset(270, 48),
			position: UDim2.fromOffset(160, 235),
			anchorPoint: new Vector2(0.5, 1),
			gradient: Theme.gradients.green,
			outlineColor: COLORS.greenStroke,
			outlineThickness: 3,
			textSize: 23,
			disabled: () => isOwned(passes()?.VIP) || GAME_PASSES.VIP.AssetId <= 0 || heroPrice() === undefined,
			onClick: () => PurchaseController.promptGamePass("VIP"),
		}),
		[8]: create("ImageLabel")({
			Name: "VIPImage",
			Size: UDim2.fromOffset(188, 188),
			Position: new UDim2(1, -112, 0.5, 0),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: () => heroImage() ?? Assets.shop,
			ScaleType: Enum.ScaleType.Fit,
		}),
		[9]: create("TextLabel")({
			Name: "VIPBonus",
			Size: UDim2.fromOffset(120, 45),
			Position: new UDim2(1, -24, 1, -20),
			AnchorPoint: new Vector2(1, 1),
			BackgroundColor3: Color3.fromRGB(255, 225, 75),
			BorderSizePixel: 0,
			Text: "+10%",
			TextSize: 30,
			FontFace: Theme.fonts.display,
			TextColor3: COLORS.wine,
			Rotation: -7,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 14) }),
			[1]: create("UIStroke")({ Color: COLORS.wineStroke, Thickness: 3 }),
		}),
	});

	const featuredCards: Instance[] = [
		createPassCard("AutoRebirth", CARD_BLUE),
		createPassCard("VIP", CARD_PURPLE),
		createPassCard("ExtraStorage1", CARD_CYAN),
	];
	const featuredGemCards: Instance[] = [
		createGemCard("GemPack4", CARD_BLUE),
		createGemCard("GemPack5", CARD_PURPLE),
		createGemCard("GemPack6", CARD_GOLD),
	];

	const progressionCards: Instance[] = [
		createPassCard("AutoRebirth", CARD_BLUE),
		createPassCard("VIP", CARD_PURPLE),
	];
	const storageCards: Instance[] = [
		createPassCard("ExtraStorage1", CARD_CYAN),
		createPassCard("ExtraStorage2", CARD_BLUE),
		createPassCard("ExtraStorage3", CARD_GOLD),
	];
	const gemPackCards: Instance[] = [];
	const gemGradients = [CARD_CYAN, CARD_PURPLE, CARD_BLUE, CARD_GOLD, CARD_PURPLE, CARD_GOLD];
	for (let index = 0; index < 6; index++) {
		const id = DEVELOPER_PRODUCT_IDS[index];
		gemPackCards.push(createGemCard(id, gemGradients[index]));
	}

	let featuredPage: ScrollingFrame | undefined;
	let passesPage: ScrollingFrame | undefined;
	let gemsPage: ScrollingFrame | undefined;

	const selectTab = (next: ShopTab) => {
		tab(next);
		status(next === "Featured"
			? "Hand-picked upgrades for your next milestones."
			: next === "Passes"
				? "Permanent upgrades and free community perks."
				: "Choose a Gem Pack or skip an active quest.");
		statusColor(Color3.fromRGB(255, 255, 255));
		if (featuredPage) featuredPage.CanvasPosition = Vector2.zero;
		if (passesPage) passesPage.CanvasPosition = Vector2.zero;
		if (gemsPage) gemsPage.CanvasPosition = Vector2.zero;
	};

	const tabCell = (id: ShopTab, icon: string) => create("Frame")({
		Name: id + "TabCell",
		Size: new UDim2(1 / 3, -8, 1, 0),
		BackgroundTransparency: 1,
		[0]: FeatureButton({
			name: id + "TabButton",
			text: id,
			icon,
			iconSize: 27,
			size: UDim2.fromScale(1, 1),
			position: UDim2.fromScale(0.5, 0.5),
			anchorPoint: new Vector2(0.5, 0.5),
			gradient: () => tab() === id
				? Theme.gradients.green
				: new ColorSequence(Color3.fromRGB(92, 15, 40), Color3.fromRGB(55, 7, 26)),
			outlineColor: () => tab() === id ? COLORS.greenStroke : COLORS.wineStroke,
			outlineThickness: 3,
			cornerRadius: 18,
			textSize: 23,
			onClick: () => selectTab(id),
		}),
	});

	featuredPage = page("FeaturedPage", () => tab() === "Featured", [
		hero,
		section("Popular Passes", "Permanent upgrades", featuredCards),
		section("Featured Gem Packs", "Boost your Gem upgrades", featuredGemCards),
	]);
	passesPage = page("PassesPage", () => tab() === "Passes", [
		section("Progression", "Permanent gameplay boosts", progressionCards),
		section("Pet Storage", "Keep more pets in your inventory", storageCards),
		section("Community Perk", "Unlock a free gameplay feature", [createGroupCard()]),
	]);
	gemsPage = page("GemsPage", () => tab() === "Gems", [
		section("Gem Packs", "More Gems for your Upgrade Tree", gemPackCards),
		section("Extras", "One-time convenience products", [createSkipQuestCard()]),
	]);

	const ownedPasses = () => tostring(passOwnedCount()) + " / " + tostring(GAME_PASS_IDS.size()) + " OWNED";

	return Window({
		name: "ShopPanel",
		title: false,
		background: false,
		close: false,
		shadow: false,
		size: new UDim2(0.86, 0, 0.88, 0),
		isFully: true,
		visible: open,
		onClose: () => UiStore.close("shop"),
		instantClose: UiStore.isInstantClosing("shop"),
		contentSize: UDim2.fromScale(1, 1),
		contentPosition: UDim2.fromScale(0, 0),
		children: [
			create("TextLabel")({
				Name: "ShopTitle",
				Size: new UDim2(0.15, 0, 0, 72),
				Position: UDim2.fromOffset(0, 0),
				BackgroundTransparency: 1,
				Text: "Shop",
				TextSize: 57,
				FontFace: Theme.fonts.display,
				TextColor3: COLORS.white,
				TextXAlignment: Enum.TextXAlignment.Left,
				[0]: outlinedText(COLORS.wineStroke, 4),
			}),
			create("Frame")({
				Name: "Tabs",
				Size: new UDim2(0.54, 0, 0, 60),
				Position: new UDim2(0.155, 0, 0, 5),
				BackgroundColor3: COLORS.wineDark,
				BorderSizePixel: 0,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("UIStroke")({ Color: COLORS.wineStroke, Thickness: 3 }),
				[2]: create("UIListLayout")({
					FillDirection: Enum.FillDirection.Horizontal,
					HorizontalAlignment: Enum.HorizontalAlignment.Center,
					VerticalAlignment: Enum.VerticalAlignment.Center,
					Padding: new UDim(0, 5),
					SortOrder: Enum.SortOrder.LayoutOrder,
				}),
				[3]: tabCell("Featured", Assets.shop),
				[4]: tabCell("Passes", Assets.autoRebirth),
				[5]: tabCell("Gems", Assets.gem),
			}),
			create("Frame")({
				Name: "GemWallet",
				Size: new UDim2(0.19, 0, 0, 58),
				Position: new UDim2(0.72, 0, 0, 6),
				BackgroundColor3: COLORS.wineDark,
				BorderSizePixel: 0,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("UIStroke")({ Color: COLORS.wineStroke, Thickness: 3 }),
				[2]: create("ImageLabel")({
					Name: "GemIcon",
					Size: UDim2.fromOffset(39, 39),
					Position: UDim2.fromOffset(10, 9),
					BackgroundTransparency: 1,
					Image: Assets.gem,
					ScaleType: Enum.ScaleType.Fit,
				}),
				[3]: create("TextLabel")({
					Name: "GemAmount",
					Size: new UDim2(1, -112, 1, 0),
					Position: UDim2.fromOffset(57, 0),
					BackgroundTransparency: 1,
					Text: () => formatCompact(gems() ?? 0),
					TextSize: 28,
					FontFace: Theme.fonts.display,
					TextColor3: COLORS.white,
					TextXAlignment: Enum.TextXAlignment.Left,
					[0]: outlinedText(COLORS.wineStroke, 3),
				}),
				[4]: FeatureButton({
					name: "OpenGemPacks",
					text: "+",
					size: UDim2.fromOffset(47, 47),
					position: new UDim2(1, -5, 0.5, 0),
					anchorPoint: new Vector2(1, 0.5),
					gradient: Theme.gradients.green,
					outlineColor: COLORS.greenStroke,
					outlineThickness: 3,
					cornerRadius: 24,
					textSize: 34,
					onClick: () => selectTab("Gems"),
				}),
			}),
			FeatureButton({
				name: "CloseShop",
				text: "X",
				size: UDim2.fromOffset(65, 65),
				position: new UDim2(1, -2, 0, 34),
				anchorPoint: new Vector2(1, 0.5),
				gradient: Theme.gradients.red,
				outlineColor: COLORS.wineStroke,
				outlineThickness: 3,
				cornerRadius: 17,
				textSize: 42,
				onClick: () => {
					if (!UiStore.isTransitioning()) UiStore.close("shop");
				},
			}),
			create("TextLabel")({
				Name: "Status",
				Size: new UDim2(1, -20, 0, 22),
				Position: UDim2.fromOffset(8, 72),
				BackgroundTransparency: 1,
				Text: status,
				TextSize: 15,
				FontFace: Theme.fonts.bold,
				TextColor3: statusColor,
				TextXAlignment: Enum.TextXAlignment.Center,
				[0]: outlinedText(COLORS.wineStroke, 2),
			}),
			featuredPage,
			passesPage,
			gemsPage,
		],
	});
}
