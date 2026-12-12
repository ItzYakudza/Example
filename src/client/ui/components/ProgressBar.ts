import { tween } from "client/ui/utils/tween";
import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface ProgressBarProps {
	/** Заполнение 0..1. Плавно анимируется через TweenService. */
	fraction: () => number;
	/** Цвет заливки: верх и низ градиента. */
	top: () => Color3;
	bottom: () => Color3;
	/** Текст поверх полоски (необязательно). */
	text?: () => string;
	textSize?: number;
	size: UDim2;
	position?: UDim2;
	anchorPoint?: Vector2;
	layoutOrder?: number;
	zIndex?: number;
}

/** Полоска прогресса в стиле Pet Simulator 99. */
export function ProgressBar(props: ProgressBarProps) {
	const [smooth] = tween(() => math.clamp(props.fraction(), 0, 1), 0.18, 0.9);

	const fillSize = () => UDim2.fromScale(math.clamp(smooth(), 0, 1), 1);
	const hasFill = () => smooth() > 0.004;

	return create("Frame")({
		Name: "ProgressBar",
		ZIndex: props.zIndex ?? 1,
		Size: props.size,
		Position: props.position,
		AnchorPoint: props.anchorPoint,
		LayoutOrder: props.layoutOrder,
		BackgroundColor3: Color3.fromRGB(0, 0, 0),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ClipsDescendants: false,

		[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		[1]: create("Frame")({
			Name: "Track",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(0, 0, 0),
			BackgroundTransparency: 0.38,
			BorderSizePixel: 0,
			ZIndex: props.zIndex ?? 1,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		}),
		[2]: create("CanvasGroup")({
			Name: "FillClip",
			Size: UDim2.fromScale(1, 1.3),
			Position: new UDim2(0, 0, -0.15, 0),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			ClipsDescendants: true,
			ZIndex: (props.zIndex ?? 1) + 1,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("Frame")({
				Name: "Fill",
				Size: fillSize,
				Position: UDim2.fromScale(0, 0),
				Visible: hasFill,
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BorderSizePixel: 0,
				ZIndex: (props.zIndex ?? 1) + 1,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("UIGradient")({
					Color: () => new ColorSequence(props.top(), props.bottom()),
					Rotation: 90,
				}),
			}),
		}),
		[3]: create("Frame")({
			Name: "FillStroke",
			Size: () => UDim2.fromScale(math.clamp(smooth(), 0, 1), 1.3),
			Position: new UDim2(0, 0, -0.15, 0),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			Visible: hasFill,
			ZIndex: (props.zIndex ?? 1) + 2,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(0, 0, 0),
				Thickness: 3,
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			}),
		}),
		[4]: create("TextLabel")({
			Name: "Label",
			Size: UDim2.fromScale(1, 1),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Text: props.text ?? "",
			TextSize: props.textSize ?? 20,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			ZIndex: (props.zIndex ?? 1) + 2,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(20, 20, 30),
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	});
}
