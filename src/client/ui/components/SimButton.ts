import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";

export interface SimButtonProps {
	name?: string;
	text: string | (() => string);
	size: UDim2;
	position?: UDim2;
	anchorPoint?: Vector2;
	color?: Color3 | (() => Color3);
	gradient?: ColorSequence | (() => ColorSequence);
	strokeColor?: Color3 | (() => Color3);
	textSize?: number;
	textScaled?: boolean;
	layoutOrder?: number;
	zIndex?: number;
	disabled?: () => boolean;
	visible?: () => boolean;
	onClick: () => void;
	/** Optional custom content rendered inside the button instead of its text. */
	content?: Instance;
}

/** Кнопка в стиле симулятора: толстая обводка, пружинит при наведении и нажатии, серая когда disabled. */
export function SimButton(props: SimButtonProps) {
	const animation = useButtonAnimation();
	const isDisabled = () => props.disabled?.() ?? false;

	return create("Frame")({
		Name: props.name ?? "SimButton",
		Size: props.size,
		Position: props.position,
		AnchorPoint: props.anchorPoint,
		BackgroundTransparency: 1,
		LayoutOrder: props.layoutOrder,
		ZIndex: props.zIndex,
		Visible: props.visible,

		[0]: create("UIScale")({ Scale: animation.scale }),

		[1]: create("TextButton")({
			Name: "Button",
			ZIndex: props.zIndex,
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: () =>
				isDisabled()
					? Color3.fromRGB(85, 88, 110)
					: typeIs(props.color, "function")
						? props.color()
						: props.color ?? Color3.fromRGB(70, 200, 100),
			Text: "",
			AutoButtonColor: false,
			Active: true,
			Selectable: true,

			Activated: () => {
				if (!isDisabled()) props.onClick();
			},
			MouseEnter: () => (isDisabled() ? animation.idle() : animation.hover()),
			MouseLeave: () => animation.idle(),
			MouseButton1Down: () => (isDisabled() ? animation.idle() : animation.press()),
			MouseButton1Up: () => (isDisabled() ? animation.idle() : animation.hover()),

			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerButton) }),
			// Рамка кнопки (не текст)
			[1]: create("UIStroke")({
				Color: () =>
					typeIs(props.strokeColor, "function")
						? props.strokeColor()
						: props.strokeColor ?? Color3.fromRGB(15, 40, 20),
				Thickness: Theme.sizes.stroke,
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			}),
			[2]: create("UIGradient")({
				Color: () => typeIs(props.gradient, "function") ? props.gradient() : props.gradient ?? new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(190, 190, 190)),
				Rotation: 90,
			}),

			// Подпись отдельным label: у неё своя обводка текста со скошенными углами
			[3]: create("TextLabel")({
				Name: "Text",
				ZIndex: props.zIndex !== undefined ? props.zIndex + 1 : undefined,
				Size: UDim2.fromScale(1, 1),
				Position: UDim2.fromScale(0.5, 0.5),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Text: props.text,
				Visible: props.content === undefined,
				TextSize: props.textSize ?? 30,
				TextScaled: props.textScaled ?? false,
				TextWrapped: props.textScaled ?? false,
				TextYAlignment: Enum.TextYAlignment.Center,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				[0]: create("UIStroke")({
					Color: Theme.colors.textOutline,
					Thickness: Theme.sizes.textStroke,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
			...(props.content !== undefined ? { [4]: props.content } : {}),
		}),
	});
}
