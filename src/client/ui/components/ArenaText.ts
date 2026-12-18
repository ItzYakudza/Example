import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface ArenaTextProps {
	name: string;
	text: string | (() => string);
	size: UDim2;
	position: UDim2;
	fontSize: number;
	color?: Color3 | (() => Color3);
	align?: Enum.TextXAlignment;
	anchor?: Vector2;
	visible?: () => boolean;
}

export function ArenaText(props: ArenaTextProps): TextLabel {
	return create("TextLabel")({
		Name: props.name,
		AnchorPoint: props.anchor ?? Vector2.zero,
		Position: props.position,
		Size: props.size,
		BackgroundTransparency: 1,
		Text: props.text,
		TextScaled: true,
		TextWrapped: false,
		TextXAlignment: props.align ?? Enum.TextXAlignment.Center,
		TextColor3: props.color ?? Theme.colors.arenaText,
		FontFace: Theme.fonts.display,
		Visible: props.visible,
		[0]: create("UITextSizeConstraint")({ MaxTextSize: props.fontSize }),
		[1]: create("UIStroke")({
			Color: Theme.colors.textOutline,
			Thickness: Theme.sizes.textStroke,
			LineJoinMode: Enum.LineJoinMode.Round,
		}),
	});
}
