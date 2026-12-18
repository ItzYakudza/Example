import { cleanup, create, source } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { ArenaText } from "client/ui/components/ArenaText";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { createCounter } from "client/ui/utils/animateNumber";
import { formatCompact } from "shared/utils/FormatNumber";
import { UiStore } from "client/ui/stores/UiStore";

type StatKey = "Rebirths" | "Shards" | "Gems" | "Tokens";

function currencyRow(key: StatKey, icon: string, gradient: ColorSequence, order: number) {
	const displayed = source(PlayerDataController.get<number>([key]) ?? 0);
	const counter = createCounter(displayed(), value => displayed(value), 7);
	cleanup(PlayerDataController.onChanged.connect((data, action) => {
		if (action.Type === "Init" || action.Path[0] === key) counter.set(data[key], action.Type === "Init");
	}));
	cleanup(() => counter.destroy());
	return create("Frame")({
		Name: key + "Row",
		LayoutOrder: order,
		Size: UDim2.fromOffset(260, 62),
		BackgroundTransparency: 1,
		[0]: create("Frame")({
			Position: UDim2.fromOffset(14, 0),
			Size: new UDim2(1, -14, 1, 0),
			BackgroundColor3: Theme.colors.arenaInk,
			BackgroundTransparency: 0.1,
			ZIndex: 0,
			[0]: create("UICorner")({ CornerRadius: new UDim(0.5, 0) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(255, 255, 255),
				Thickness: Theme.sizes.stroke,
				[0]: create("UIGradient")({ Color: gradient, Rotation: 80 }),
			}),
		}),
		[1]: create("ImageLabel")({
			Name: "Icon",
			Size: UDim2.fromOffset(66, 66),
			Position: UDim2.fromScale(0, 0.5),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,
			Image: icon,
			ScaleType: Enum.ScaleType.Fit,
		}),
		[2]: ArenaText({
			name: "Caption", text: key, fontSize: 18, color: gradient.Keypoints[1].Value,
			position: UDim2.fromOffset(76, 2), size: UDim2.fromOffset(160, 21), align: Enum.TextXAlignment.Left,
		}),
		[3]: ArenaText({
			name: "Value", text: () => formatCompact(displayed()), fontSize: 32,
			position: UDim2.fromOffset(75, 22), size: UDim2.fromOffset(168, 36), align: Enum.TextXAlignment.Left,
		}),
	});
}

export function Currencies() {
	const petsOpen = UiStore.isOpen("pets");
	return create("Frame")({
		Name: "CurrenciesHud",
		Size: UDim2.fromOffset(260, 284),
		Visible: () => !petsOpen(),
		Position: new UDim2(0, 32, 1, -36),
		AnchorPoint: new Vector2(0, 1),
		BackgroundTransparency: 1,
		[0]: create("UIListLayout")({ Padding: new UDim(0, 12), SortOrder: Enum.SortOrder.LayoutOrder }),
		[1]: currencyRow("Rebirths", Assets.rebirth, Theme.rarity.Epic, 1),
		[2]: currencyRow("Tokens", Assets.shinyStar, Theme.rarity.Legendary, 2),
		[3]: currencyRow("Gems", Assets.gem, Theme.gradients.gems, 3),
		[4]: currencyRow("Shards", Assets.baseCurrency, Theme.gradients.green, 4),
	});
}

export const CURRENCIES_ANCHORS = {
	shards: new UDim2(0, 292, 1, -67),
	gems: new UDim2(0, 292, 1, -141),
} as const;
