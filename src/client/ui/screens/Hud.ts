import { create } from "@rbxts/vide";
import { IconButton } from "client/ui/components/IconButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { formatCompact } from "shared/utils/FormatNumber";

/** Постоянные элементы: гемы справа сверху, кнопки Rebirth и Stats слева. */
export function Hud() {
	const gems = PlayerDataStore.get<number>(["Gems"]);

	return create("Frame")({
		Name: "Hud",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		// ---------- Гемы ----------
		[0]: create("Frame")({
			Name: "Gems",
			Size: UDim2.fromOffset(280, 72),
			Position: new UDim2(1, -32, 0, 32),
			AnchorPoint: new Vector2(1, 0),
			BackgroundColor3: Color3.fromRGB(24, 26, 48),
			BackgroundTransparency: 0.15,
			BorderSizePixel: 0,

			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(15, 16, 32),
				Thickness: 4,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),

			[2]: create("ImageLabel")({
				Name: "Icon",
				Size: UDim2.fromOffset(60, 60),
				Position: new UDim2(0, 8, 0.5, 0),
				AnchorPoint: new Vector2(0, 0.5),
				BackgroundTransparency: 1,
				Image: Assets.gem,
				ScaleType: Enum.ScaleType.Fit,
			}),

			[3]: create("TextLabel")({
				Name: "Value",
				Size: new UDim2(1, -88, 1, 0),
				Position: UDim2.fromOffset(76, 0),
				BackgroundTransparency: 1,
				Text: () => formatCompact(gems() ?? 0),
				TextSize: 40,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(120, 235, 255),
				TextXAlignment: Enum.TextXAlignment.Left,

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(0, 40, 60),
					Thickness: 4,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
		}),

		// ---------- Кнопки слева ----------
		[1]: create("Frame")({
			Name: "SideButtons",
			Size: UDim2.fromOffset(120, 280),
			Position: new UDim2(0, 32, 0.5, 0),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,

			[0]: create("UIListLayout")({
				Padding: new UDim(0, 16),
				SortOrder: Enum.SortOrder.LayoutOrder,
				VerticalAlignment: Enum.VerticalAlignment.Center,
			}),

			[1]: IconButton({
				name: "RebirthButton",
				image: Assets.rebirth,
				label: "Rebirth",
				layoutOrder: 1,
				onClick: () => UiStore.toggle("rebirth"),
			}),
			[2]: IconButton({
				name: "StatsButton",
				image: Assets.stats,
				label: "Stats",
				layoutOrder: 2,
				onClick: () => UiStore.toggle("stats"),
			}),
		}),
	});
}
