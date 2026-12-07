import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface CounterDisplayProps {
	name: string;
	caption: string;
	icon: string;
	value: () => string;
	/** Множитель размера (для «пульса» при приросте). */
	scale: () => number;
	width: number;
	/** Градиент заливки числа сверху вниз. */
	gradient: ColorSequence;
	strokeColor: Color3;
	autoWidth?: boolean;
	anchorPoint?: Vector2;
	position?: UDim2;
	valueAlignment?: Enum.TextXAlignment;
	captionAlignment?: Enum.TextXAlignment;
	layoutOrder?: number;
	visible?: () => boolean;
	footerText?: () => string;
}

/**
 * Счётчик в стиле симулятора: маленькая подпись с обводкой, под ней крупное число
 * с градиентом и толстой обводкой. Клики и гемы используют один и тот же вид.
 */
export function CounterDisplay(props: CounterDisplayProps) {
	return create("Frame")({
		Name: props.name,
		Size: props.autoWidth ? UDim2.fromOffset(0, props.footerText ? 150 : 120) : UDim2.fromOffset(props.width, props.footerText ? 150 : 120),
		AutomaticSize: props.autoWidth ? Enum.AutomaticSize.X : Enum.AutomaticSize.None,
		Position: props.position ?? UDim2.fromOffset(0, 0),
		AnchorPoint: props.anchorPoint ?? Vector2.zero,
		BackgroundTransparency: 1,
		LayoutOrder: props.layoutOrder,
		Visible: props.visible ?? true,

		//[0]: create("UIScale")({ Scale: props.scale }),

		[1]: create("ImageLabel")({
			Name: "Icon",
			Size: UDim2.fromOffset(76, 76),
			Position: new UDim2(0, 0, 0.5, 12),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,
			Image: props.icon,
			ScaleType: Enum.ScaleType.Fit,
		}),

		[2]: create("TextLabel")({
			Name: "Caption",
			Size: props.autoWidth ? UDim2.fromOffset(0, 36) : new UDim2(1, -88, 0, 36),
			AutomaticSize: props.autoWidth ? Enum.AutomaticSize.X : Enum.AutomaticSize.None,
			Position: UDim2.fromOffset(88, 0),
			BackgroundTransparency: 1,
			Text: props.caption,
			TextSize: 28,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
				TextXAlignment: props.captionAlignment ?? Enum.TextXAlignment.Left,

			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: Theme.sizes.textStroke,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

		[3]: create("TextLabel")({
			Name: "Value",
			Size: props.autoWidth ? UDim2.fromOffset(0, 84) : new UDim2(1, -88, 0, 84),
			AutomaticSize: props.autoWidth ? Enum.AutomaticSize.X : Enum.AutomaticSize.None,
			Position: UDim2.fromOffset(88, 32),
			BackgroundTransparency: 1,
			Text: props.value,
			TextSize: 72,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextXAlignment: props.valueAlignment ?? Enum.TextXAlignment.Left,

			[0]: create("UIGradient")({
				Color: props.gradient,
				Rotation: 90,
			}),
			[1]: create("UIStroke")({
				Color: props.strokeColor,
				Thickness: Theme.sizes.strokeStrong,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
			[2]: create("UIScale")({ Scale: props.scale }),
		}),
		...(props.footerText !== undefined ? { [4]: create("TextLabel")({
			Name: "Footer",
			Size: new UDim2(1, -88, 0, 26),
			Position: UDim2.fromOffset(88, 112),
			BackgroundTransparency: 1,
			Text: props.footerText,
			TextSize: 22,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 220, 115),
			TextXAlignment: Enum.TextXAlignment.Left,
			TextYAlignment: Enum.TextYAlignment.Center,
			[0]: create("UIStroke")({
				Color: Color3.fromRGB(35, 25, 55),
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}) } : {}),

	});
}
