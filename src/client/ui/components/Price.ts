import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface PriceProps {
	name?: string;
	icon: string;
	value: string | number | (() => string | number);
	height?: number;
	position?: UDim2;
	iconSize?: number;
	textSize?: number;
	fontFace?: Font;
	color?: Color3 | (() => Color3);
	strokeColor?: Color3;
	strokeThickness?: number;
	layoutOrder?: number;
	visible?: boolean | (() => boolean);
	iconVisible?: boolean | (() => boolean);
	/** Optional fixed width; enables left/center/right alignment of the icon + value group. */
	width?: number;
	alignment?: "Left" | "Center" | "Right";
}

/** Compact currency label. Numeric zero is rendered as FREE without a currency icon. */
export function Price(props: PriceProps) {
	const getValue = () => typeIs(props.value, "function") ? props.value() : props.value;
	const isFree = () => typeIs(getValue(), "number") && getValue() === 0;
	const displayValue = () => isFree() ? "FREE" : tostring(getValue());
	return create("Frame")({
		Name: props.name ?? "Price",
		Size: UDim2.fromOffset(props.width ?? 0, props.height ?? 24),
		AutomaticSize: props.width !== undefined ? Enum.AutomaticSize.Y : Enum.AutomaticSize.X,
		Position: props.position ?? UDim2.fromScale(0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		LayoutOrder: props.layoutOrder,
		Visible: props.visible ?? true,

		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			Padding: new UDim(0, Theme.sizes.priceGap),
			SortOrder: Enum.SortOrder.LayoutOrder,
			HorizontalAlignment: props.alignment === "Left" ? Enum.HorizontalAlignment.Left : props.alignment === "Right" ? Enum.HorizontalAlignment.Right : Enum.HorizontalAlignment.Center,
			VerticalAlignment: Enum.VerticalAlignment.Center,
		}),
		[1]: create("UIPadding")({
			PaddingLeft: new UDim(0, 3),
			PaddingRight: new UDim(0, 3),
		}),
		[2]: create("ImageLabel")({
			Name: "CurrencyIcon",
			Size: UDim2.fromOffset(props.iconSize ?? 20, props.iconSize ?? 20),
			BackgroundTransparency: 1,
			Image: props.icon,
			Visible: props.iconVisible ?? (() => !isFree()),
			ScaleType: Enum.ScaleType.Fit,
			LayoutOrder: 1,
		}),
		[3]: create("TextLabel")({
			Name: "Value",
			Size: UDim2.fromOffset(0, props.height ?? 24),
			AutomaticSize: Enum.AutomaticSize.X,
			BackgroundTransparency: 1,
			Text: displayValue,
			TextSize: props.textSize ?? 14,
			FontFace: props.fontFace ?? Theme.fonts.bold,
			TextColor3: () => typeIs(props.color, "function") ? props.color() : props.color ?? Color3.fromRGB(235, 238, 245),
			TextXAlignment: props.alignment === "Left" ? Enum.TextXAlignment.Left : props.alignment === "Right" ? Enum.TextXAlignment.Right : Enum.TextXAlignment.Center,
			TextYAlignment: Enum.TextYAlignment.Center,
			TextWrapped: false,
			LayoutOrder: 2,
			[0]: create("UIStroke")({
				Color: props.strokeColor ?? Theme.colors.textOutline,
				Thickness: props.strokeThickness ?? Theme.sizes.priceStroke,
			}),
		}),
	});
}
