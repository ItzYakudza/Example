import { create, source, spring } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface IconButtonProps {
	name: string;
	image: string;
	label: string;
	onClick: () => void;
	layoutOrder?: number;
}

/** Кнопка-иконка с подписью в стиле симулятора: пружинит при наведении и нажатии. */
export function IconButton(props: IconButtonProps) {
	const target = source(1);
	const [scale] = spring(target, 0.1, 0.6);

	return create("Frame")({
		Name: props.name,
		Size: UDim2.fromOffset(120, 132),
		BackgroundTransparency: 1,
		LayoutOrder: props.layoutOrder,

		[0]: create("UIScale")({ Scale: scale }),

		[1]: create("ImageButton")({
			Name: "Icon",
			Size: UDim2.fromOffset(96, 96),
			Position: new UDim2(0.5, 0, 0, 0),
			AnchorPoint: new Vector2(0.5, 0),
			BackgroundTransparency: 1,
			Image: props.image,
			ScaleType: Enum.ScaleType.Fit,
			AutoButtonColor: false,
			Activated: () => props.onClick(),
			MouseEnter: () => target(1.1),
			MouseLeave: () => target(1),
			MouseButton1Down: () => target(0.9),
			MouseButton1Up: () => target(1.1),
		}),

		[2]: create("TextLabel")({
			Name: "Label",
			Size: new UDim2(1, 0, 0, 28),
			Position: UDim2.fromOffset(0, 100),
			BackgroundTransparency: 1,
			Text: props.label,
			TextSize: 22,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(20, 20, 30),
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	});
}
