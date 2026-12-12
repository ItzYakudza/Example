import { create, derive } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";
import { attachBadgePulse } from "client/ui/utils/badgePulse";

export interface BadgeProps {
	name?: string;
	/** true shows "!", a number shows its count, and false/zero hides the badge. */
	value: () => boolean | number;
	position: UDim2;
	anchorPoint?: Vector2;
	textSize?: number;
	font?: Font;
	zIndex?: number;
}

/** Shared badge that owns visibility, count formatting, sizing and pulse behavior. */
export function Badge(props: BadgeProps) {
	const zIndex = props.zIndex ?? 3;
	const textSize = props.textSize ?? 24;
	const font = props.font ?? Theme.fonts.display;
	const current = derive(props.value);

	const visible = () => {
		const value = current();
		return typeIs(value, "boolean") ? value : value > 0;
	};

	const text = () => {
		const value = current();
		if (typeIs(value, "boolean")) return value ? "!" : "";
		return value > 999 ? "999+" : tostring(math.floor(value));
	};

	const pulse = create("Frame")({
		Name: "Pulse",
		Size: UDim2.fromOffset(34, 34),
		Position: new UDim2(0.5, 0, 0.5, 0),
		AnchorPoint: new Vector2(0.5, 0.5),
		AutomaticSize: Enum.AutomaticSize.X,
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BackgroundTransparency: 0.48,
		BorderSizePixel: 0,
		Visible: visible,
		ZIndex: zIndex,
		[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		[1]: create("UIPadding")({
			PaddingLeft: new UDim(0, 8),
			PaddingRight: new UDim(0, 8),
		}),
		[2]: create("TextLabel")({
			Size: UDim2.fromOffset(0, 34),
			AutomaticSize: Enum.AutomaticSize.X,
			BackgroundTransparency: 1,
			Text: text,
			TextTransparency: 1,
			TextSize: textSize,
			FontFace: font,
		}),
	});
	attachBadgePulse(pulse);

	return create("Frame")({
		Name: props.name ?? "Badge",
		Size: UDim2.fromOffset(34, 34),
		Position: props.position,
		AnchorPoint: props.anchorPoint ?? new Vector2(1, 0.5),
		BackgroundTransparency: 1,
		Visible: visible,
		Active: false,
		ZIndex: zIndex,
		[0]: pulse,
		[1]: create("Frame")({
			Name: "Face",
			Size: UDim2.fromOffset(34, 34),
			Position: new UDim2(0.5, 0, 0.5, 0),
			AnchorPoint: new Vector2(0.5, 0.5),
			AutomaticSize: Enum.AutomaticSize.X,
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BorderSizePixel: 0,
			ZIndex: zIndex + 1,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({
				Color: Theme.colors.outline,
				Thickness: Theme.sizes.textStroke,
			}),
			[2]: create("UIGradient")({
				Color: Theme.gradients.red,
				Rotation: 90,
			}),
			[3]: create("UIPadding")({
				PaddingLeft: new UDim(0, 8),
				PaddingRight: new UDim(0, 8),
			}),
			[4]: create("TextLabel")({
				Name: "Text",
				Size: UDim2.fromOffset(0, 34),
				Position: new UDim2(0.5, 0, 0.5, 0),
				AnchorPoint: new Vector2(0.5, 0.5),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundTransparency: 1,
				Text: text,
				TextSize: textSize,
				TextXAlignment: Enum.TextXAlignment.Center,
				TextYAlignment: Enum.TextYAlignment.Center,
				TextWrapped: false,
				FontFace: font,
				TextColor3: Color3.fromRGB(255, 255, 255),
				ZIndex: zIndex + 2,
				[0]: create("UIStroke")({
					Color: Theme.colors.textOutline,
					Thickness: Theme.sizes.textStroke,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
		}),
	});
}
