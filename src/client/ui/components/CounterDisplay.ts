import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface CounterDisplayProps {
	name: string;
	caption: string;
	icon: string;
	value: () => string;
	/** Множитель размера числа для короткого импульса при приросте. */
	scale: () => number;
	width: number;
	gradient: ColorSequence;
	strokeColor: Color3;
	autoWidth?: boolean;
	anchorPoint?: Vector2;
	position?: UDim2;
	valueAlignment?: Enum.TextXAlignment;
	captionAlignment?: Enum.TextXAlignment;
	layoutOrder?: number;
	visible?: () => boolean;
}

/** Компактная карточка ресурса для общей верхней панели. */
export function CounterDisplay(props: CounterDisplayProps) {
	return create("Frame")({
		Name: props.name,
		Size: UDim2.fromOffset(props.width, 86),
		Position: props.position ?? UDim2.fromOffset(0, 0),
		AnchorPoint: props.anchorPoint ?? Vector2.zero,
		BackgroundColor3: Color3.fromRGB(39, 44, 64),
		BackgroundTransparency: 0.08,
		BorderSizePixel: 0,
		LayoutOrder: props.layoutOrder,
		Visible: props.visible ?? true,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(76, 83, 112),
			Thickness: 1.5,
			Transparency: 0.28,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		[2]: create("ImageLabel")({
			Name: "Icon",
			Size: UDim2.fromOffset(56, 56),
			Position: new UDim2(0, 14, 0.5, 0),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,
			Image: props.icon,
			ScaleType: Enum.ScaleType.Fit,
		}),
		[3]: create("TextLabel")({
			Name: "Caption",
			Size: new UDim2(1, -84, 0, 22),
			Position: UDim2.fromOffset(78, 8),
			BackgroundTransparency: 1,
			Text: props.caption,
			TextSize: 17,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(177, 187, 211),
			TextXAlignment: props.captionAlignment ?? Enum.TextXAlignment.Left,
			TextYAlignment: Enum.TextYAlignment.Center,
		}),
		[4]: create("TextLabel")({
			Name: "Value",
			Size: new UDim2(1, -84, 0, 48),
			Position: UDim2.fromOffset(78, 29),
			BackgroundTransparency: 1,
			Text: props.value,
			TextSize: 42,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextXAlignment: props.valueAlignment ?? Enum.TextXAlignment.Left,
			TextYAlignment: Enum.TextYAlignment.Center,
			TextTruncate: Enum.TextTruncate.AtEnd,

			[0]: create("UIGradient")({
				Color: props.gradient,
				Rotation: 90,
			}),
			[1]: create("UIStroke")({
				Color: props.strokeColor,
				Thickness: Theme.sizes.stroke,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
			[2]: create("UIScale")({ Scale: props.scale }),
		}),
	});
}
