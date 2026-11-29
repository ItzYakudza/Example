import { create, source, spring } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface SimButtonProps {
	name?: string;
	text: string | (() => string);
	size: UDim2;
	position?: UDim2;
	anchorPoint?: Vector2;
	color?: Color3 | (() => Color3);
	strokeColor?: Color3;
	textSize?: number;
	layoutOrder?: number;
	disabled?: () => boolean;
	onClick: () => void;
}

/** Кнопка в стиле симулятора: толстая обводка, пружинит при наведении и нажатии, серая когда disabled. */
export function SimButton(props: SimButtonProps) {
	const target = source(1);
	const [scale] = spring(target, 0.1, 0.6);
	const isDisabled = () => props.disabled?.() ?? false;

	return create("Frame")({
		Name: props.name ?? "SimButton",
		Size: props.size,
		Position: props.position,
		AnchorPoint: props.anchorPoint,
		BackgroundTransparency: 1,
		LayoutOrder: props.layoutOrder,

		[0]: create("UIScale")({ Scale: scale }),

		[1]: create("TextButton")({
			Name: "Button",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: () => (isDisabled() ? Color3.fromRGB(85, 88, 110) : typeIs(props.color, "function") ? props.color() : props.color ?? Color3.fromRGB(70, 200, 100)),
			Text: props.text,
			TextSize: props.textSize ?? 30,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			AutoButtonColor: false,

			Activated: () => {
				if (!isDisabled()) props.onClick();
			},
			MouseEnter: () => target(isDisabled() ? 1 : 1.07),
			MouseLeave: () => target(1),
			MouseButton1Down: () => target(isDisabled() ? 1 : 0.92),
			MouseButton1Up: () => target(isDisabled() ? 1 : 1.07),

			[0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
			[1]: create("UIStroke")({
				Color: props.strokeColor ?? Color3.fromRGB(15, 40, 20),
				Thickness: 4,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
			[2]: create("UIGradient")({
				Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(190, 190, 190)),
				Rotation: 90,
			}),
		}),
	});
}
