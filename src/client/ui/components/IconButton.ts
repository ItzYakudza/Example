import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
import { attachBadgePulse } from "client/ui/utils/badgePulse";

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
		const pulse = create("Frame")({
			Name: "BadgePulse",
			Size: UDim2.fromOffset(34, 34),
			Position: new UDim2(1, 0, 0, 17),
			AnchorPoint: new Vector2(1, 0.5),
			AutomaticSize: Enum.AutomaticSize.X,
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BackgroundTransparency: 0.48,
			BorderSizePixel: 0,
			Visible: badgeVisible,
			ZIndex: 2,
 			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIPadding")({
				PaddingLeft: new UDim(0, 8),
				PaddingRight: new UDim(0, 8),
			}),
			[2]: create("TextLabel")({
				Size: UDim2.fromOffset(0, 34),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundTransparency: 1,
				Text: () => badgeText?.() ?? "!",
				TextTransparency: 1,
				TextSize: 24,
				FontFace: Theme.fonts.display,
			}),
		});
		attachBadgePulse(pulse);
		kids[3] = create("Frame")({
			Name: "BadgeContainer",
			Size: UDim2.fromOffset(34, 34),
			Position: UDim2.fromOffset(128, 0),
			AnchorPoint: new Vector2(1, 0),
			BackgroundTransparency: 1,
			Visible: badgeVisible,
			ZIndex: 3,
			[0]: pulse,
			[1]: create("Frame")({
				Name: "Badge",
				Size: UDim2.fromOffset(34, 34),
				Position: new UDim2(1, 0, 0.5, 0),
				AnchorPoint: new Vector2(1, 0.5),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BorderSizePixel: 0,
				ZIndex: 3,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("UIStroke")({
					Color: Theme.colors.outline,
					Thickness: Theme.sizes.textStroke,
				}),
				[2]: create("UIGradient")({
					Color: new ColorSequence(Color3.fromRGB(255, 130, 130), Color3.fromRGB(190, 40, 50)),
					Rotation: 90,
				}),
				[3]: create("UIPadding")({
					PaddingLeft: new UDim(0, 8),
					PaddingRight: new UDim(0, 8),
				}),
				[4]: create("TextLabel")({
					Size: UDim2.fromOffset(0, 34),
					AutomaticSize: Enum.AutomaticSize.X,
					BackgroundTransparency: 1,
					Text: () => badgeText?.() ?? "!",
					TextSize: 24,
					TextXAlignment: Enum.TextXAlignment.Center,
					TextYAlignment: Enum.TextYAlignment.Center,
					FontFace: Theme.fonts.display,
					TextColor3: Color3.fromRGB(255, 255, 255),
					[0]: create("UIStroke")({
						Color: Theme.colors.textOutline,
						Thickness: Theme.sizes.textStroke,
						LineJoinMode: Enum.LineJoinMode.Bevel,
					}),
				}),
			}),
		});
	}

	return create("Frame")({
		Name: props.name,
		Size: UDim2.fromOffset(120, 132),
		BackgroundTransparency: 1,
		LayoutOrder: props.layoutOrder,
		...kids,
	});
}
