import { tween } from "client/ui/utils/tween";
import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface ProgressBarProps {
	fraction: () => number;
	top: () => Color3;
	bottom: () => Color3;
	text?: () => string;
	textSize?: number;
	size: UDim2;
	position?: UDim2;
	anchorPoint?: Vector2;
	layoutOrder?: number;
	zIndex?: number;
}

/** Rounded progress bar without CanvasGroup or custom end-cap geometry. */
export function ProgressBar(props: ProgressBarProps) {
	const [smooth] = tween(() => math.clamp(props.fraction(), 0, 1), 0.22);
	const baseZ = props.zIndex ?? 1;

	return create("Frame")({
		Name: "ProgressBar",
		ZIndex: baseZ,
		Size: props.size,
		Position: props.position,
		AnchorPoint: props.anchorPoint,
		LayoutOrder: props.layoutOrder,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		[0]: create("Frame")({
			Name: "Track",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(0, 0, 0),
			BackgroundTransparency: 0.38,
			BorderSizePixel: 0,
			ClipsDescendants: true,
			ZIndex: baseZ,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({
				Color: Theme.colors.outline,
				Thickness: 3,
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
				ZIndex: baseZ + 2,
			}),
			[2]: create("Frame")({
				Name: "Fill",
				Size: () => UDim2.fromScale(math.clamp(smooth(), 0, 1), 1),
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BorderSizePixel: 0,
				Visible: () => smooth() > 0.004,
				ZIndex: baseZ + 1,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("UIGradient")({
					Color: () => new ColorSequence(props.top(), props.bottom()),
					Rotation: 90,
				}),
			}),
		}),
		[1]: create("TextLabel")({
			Name: "Label",
			Size: UDim2.fromScale(1, 1),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Text: props.text ?? "",
			TextSize: props.textSize ?? 20,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			ZIndex: baseZ + 3,
			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	});
}
