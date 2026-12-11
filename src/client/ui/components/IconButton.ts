import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
import { Badge } from "client/ui/components/Badge";

export interface IconButtonProps {
	name: string;
	/** Картинка иконки. Пустая строка: рисуется цветная плитка с glyph. */
	image: string;
	/** Надпись на плитке, пока нет картинки. */
	glyph?: string;
	/** Цвет плитки, пока нет картинки. */
	tint?: Color3;
	label: string;
	onClick: () => void;
	layoutOrder?: number;
	/** Красный бейдж «!»: показывается, пока вернётся true (например, можно сделать реберт). */
	badge?: () => boolean;
	/** Optional numeric badge content, hidden when it resolves to an empty string. */
	badgeText?: () => string;
	visible?: boolean | (() => boolean);
}

/** Кнопка-иконка с подписью в стиле симулятора: пружинит при наведении и нажатии, бейдж «подпрыгивает». */
export function IconButton(props: IconButtonProps) {
	const animation = useButtonAnimation(Theme.motion.iconHoverScale, Theme.motion.iconPressScale);

	const handlers = {
		Activated: () => props.onClick(),
		MouseEnter: animation.hover,
		MouseLeave: animation.idle,
		MouseButton1Down: animation.press,
		MouseButton1Up: animation.hover,
	};

	const icon =
		props.image !== ""
			? create("ImageButton")({
					Name: "Icon",
					Size: UDim2.fromOffset(96, 96),
					Position: new UDim2(0.5, 0, 0, 0),
					AnchorPoint: new Vector2(0.5, 0),
					BackgroundTransparency: 1,
					Image: props.image,
					ScaleType: Enum.ScaleType.Fit,
					AutoButtonColor: false,
					...handlers,
				})
			: create("TextButton")({
					Name: "Icon",
					Size: UDim2.fromOffset(96, 96),
					Position: new UDim2(0.5, 0, 0, 0),
					AnchorPoint: new Vector2(0.5, 0),
					BackgroundColor3: props.tint ?? Color3.fromRGB(40, 120, 255),
					Text: "",
					AutoButtonColor: false,
					...handlers,

					[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerIcon) }),
					[1]: create("UIStroke")({
						Color: Theme.colors.outline,
						Thickness: Theme.sizes.iconStroke,
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
					}),
					[2]: create("UIGradient")({
						Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(170, 170, 185)),
						Rotation: 90,
					}),
					[3]: create("TextLabel")({
						Size: UDim2.fromScale(1, 1),
						BackgroundTransparency: 1,
						Text: props.glyph ?? "?",
						TextSize: 30,
						FontFace: Theme.fonts.display,
						TextColor3: Color3.fromRGB(255, 255, 255),

						[0]: create("UIStroke")({
							Color: Theme.colors.textOutline,
							Thickness: Theme.sizes.textStrokeStrong,
							LineJoinMode: Enum.LineJoinMode.Bevel,
						}),
					}),
				});

	const kids: Record<number, Instance> = {
		[0]: create("UIScale")({ Scale: animation.scale }),
		[1]: icon,

		[2]: create("TextLabel")({
			Name: "Label",
			Size: new UDim2(1, 0, 0, 36),
			Position: UDim2.fromOffset(0, 100),
			BackgroundTransparency: 1,
			Text: props.label,
			TextSize: 28,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),

			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: Theme.sizes.textStroke,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	};

	const badge = props.badge;
	const badgeText = props.badgeText;
	if (badge !== undefined || badgeText !== undefined) {
		const badgeVisible = () => (badge?.() ?? false) || (badgeText?.() ?? "") !== "";
		kids[3] = Badge({
			name: "BadgeContainer",
			position: UDim2.fromOffset(128, 17),
			anchorPoint: new Vector2(1, 0.5),
			visible: badgeVisible,
			text: () => badgeText?.() ?? "!",
			textSize: 24,
			zIndex: 3,
		});
	}

	return create("Frame")({
		Name: props.name,
		Size: UDim2.fromOffset(120, 132),
		BackgroundTransparency: 1,
		LayoutOrder: props.layoutOrder,
		Visible: props.visible ?? true,
		...kids,
	});
}
