import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
import { Badge } from "client/ui/components/Badge";

export interface IconButtonProps {
	name: string;
	image: string;
	glyph?: string;
	tint?: Color3;
	label: string;
	onClick: () => void;
	layoutOrder?: number;
	badge?: () => boolean;
	badgeText?: () => string;
}

/** Компактная кнопка боковой навигации с общей анимацией и бейджем. */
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
					Size: UDim2.fromOffset(80, 80),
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
					Size: UDim2.fromOffset(80, 80),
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
						TextSize: 24,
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
			Size: new UDim2(1, 0, 0, 28),
			Position: UDim2.fromOffset(0, 82),
			BackgroundTransparency: 1,
			Text: props.label,
			TextSize: 22,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: Theme.sizes.textStroke,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	};

	if (props.badge !== undefined || props.badgeText !== undefined) {
		const badgeVisible = () => (props.badge?.() ?? false) || (props.badgeText?.() ?? "") !== "";
		kids[3] = Badge({
			name: "BadgeContainer",
			position: UDim2.fromOffset(106, 13),
			anchorPoint: new Vector2(1, 0.5),
			visible: badgeVisible,
			text: () => props.badgeText?.() ?? "!",
			textSize: 22,
			zIndex: 3,
		});
	}

	return create("Frame")({
		Name: props.name,
		Size: UDim2.fromOffset(108, 112),
		BackgroundTransparency: 1,
		LayoutOrder: props.layoutOrder,
		...kids,
	});
}
