import { UserInputService } from "@rbxts/services";
import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface KeyHintProps {
	key: Enum.KeyCode;
	size?: number;
	textSize?: number;
	position?: UDim2;
	anchorPoint?: Vector2;
	layoutOrder?: number;
	zIndex?: number;
}

/** Small rounded key cap ("E", "1"...) that shows which key triggers an action. The label follows the player's keyboard layout. */
export function KeyHint(props: KeyHintProps) {
	const size = props.size ?? 38;
	const zIndex = props.zIndex ?? 1;
	return create("Frame")({
		Name: "KeyHint",
		Size: UDim2.fromOffset(size, size),
		Position: props.position,
		AnchorPoint: props.anchorPoint,
		LayoutOrder: props.layoutOrder,
		ZIndex: zIndex,
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		[0]: create("UICorner")({ CornerRadius: new UDim(0.28, 0) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.textStroke }),
		[2]: create("UIGradient")({ Color: Theme.gradients.gloss, Rotation: 90 }),
		[3]: create("TextLabel")({
			Name: "Key",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Text: props.key !== undefined ? UserInputService.GetStringForKeyCode(props.key) : "",
			TextSize: props.textSize ?? math.floor(size * 0.58),
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(35, 38, 70),
			ZIndex: zIndex + 1,
		}),
	});
}
