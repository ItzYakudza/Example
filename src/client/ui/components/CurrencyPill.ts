import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface CurrencyPillProps {
	name: string;
	icon: string;
	value: () => string;
	/** Множитель размера (для «пульса» при приросте). */
	scale: () => number;
	width: number;
	textColor: Color3;
	strokeColor: Color3;
	layoutOrder?: number;
}

/** Плашка валюты: иконка слева, число справа. Клики и гемы выглядят одинаково. */
export function CurrencyPill(props: CurrencyPillProps) {
	return create("Frame")({
		Name: props.name,
		Size: UDim2.fromOffset(props.width, 84),
		BackgroundTransparency: 1,
		LayoutOrder: props.layoutOrder,

		[0]: create("UIScale")({ Scale: props.scale }),

		[1]: create("Frame")({
			Name: "Body",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BorderSizePixel: 0,

			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(12, 13, 30),
				Thickness: 5,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
			[2]: create("UIGradient")({
				Color: new ColorSequence(Color3.fromRGB(62, 68, 128), Color3.fromRGB(26, 28, 58)),
				Rotation: 90,
			}),

			[3]: create("ImageLabel")({
				Name: "Icon",
				Size: UDim2.fromOffset(68, 68),
				Position: new UDim2(0, 10, 0.5, 0),
				AnchorPoint: new Vector2(0, 0.5),
				BackgroundTransparency: 1,
				Image: props.icon,
				ScaleType: Enum.ScaleType.Fit,
			}),

			[4]: create("TextLabel")({
				Name: "Value",
				Size: new UDim2(1, -100, 1, 0),
				Position: UDim2.fromOffset(86, 0),
				BackgroundTransparency: 1,
				Text: props.value,
				TextSize: 46,
				FontFace: Theme.fonts.display,
				TextColor3: props.textColor,
				TextXAlignment: Enum.TextXAlignment.Left,

				[0]: create("UIStroke")({
					Color: props.strokeColor,
					Thickness: 5,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
		}),
	});
}
