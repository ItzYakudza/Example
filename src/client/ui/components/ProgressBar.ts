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

/** Progress fill with a rounded left cap and a square right edge, without CanvasGroup. */
export function ProgressBar(props: ProgressBarProps) {
	const [smooth] = tween(() => math.clamp(props.fraction(), 0, 1), 0.18, 0.9);
	const fillSize = () => UDim2.fromScale(math.clamp(smooth(), 0, 1), 1);
	const hasFill = () => smooth() > 0.004;
	const baseZ = props.zIndex ?? 1;

	const fillSquareEnd = create("Frame")({
		Name: "FillSquareEnd",
		Size: () => (smooth() < 0.08 ? UDim2.fromScale(0.5, 1) : UDim2.fromOffset(14, 0)),
		Position: () => (smooth() < 0.08 ? UDim2.fromScale(1, 0) : new UDim2(1, -14, 0, 0)),
		AnchorPoint: new Vector2(1, 0),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		ZIndex: baseZ + 3,
		[0]: create("UIGradient")({ Color: () => new ColorSequence(props.top(), props.bottom()), Rotation: 90 }),
		[1]: create("Frame")({
			Name: "TopEdge",
			Size: new UDim2(1, 0, 0, 3),
			BackgroundColor3: Color3.fromRGB(0, 0, 0),
			BorderSizePixel: 0,
			ZIndex: baseZ + 4,
		}),
		[2]: create("Frame")({
			Name: "BottomEdge",
			Size: new UDim2(1, 0, 0, 3),
			Position: new UDim2(0, 0, 1, -3),
			BackgroundColor3: Color3.fromRGB(0, 0, 0),
			BorderSizePixel: 0,
			ZIndex: baseZ + 4,
		}),
		[3]: create("Frame")({
			Name: "RightEdge",
			Size: new UDim2(0, 3, 1, 0),
			Position: new UDim2(1, -3, 0, 0),
			BackgroundColor3: Color3.fromRGB(0, 0, 0),
			BorderSizePixel: 0,
			ZIndex: baseZ + 4,
		}),
	}) as Frame;

	const fill = create("Frame")({
		Name: "Fill",
		Size: fillSize,
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		Visible: hasFill,
		ZIndex: baseZ + 1,
		[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		[1]: create("UIGradient")({ Color: () => new ColorSequence(props.top(), props.bottom()), Rotation: 90 }),
		[2]: fillSquareEnd,
	}) as Frame;

	const fillStroke = create("Frame")({
		Name: "FillStroke",
		Size: fillSize,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Visible: hasFill,
		ZIndex: baseZ + 2,
		[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(0, 0, 0),
			Thickness: 3,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
	}) as Frame;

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
			[1]: fill,
			[2]: fillStroke,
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
			ZIndex: baseZ + 4,
			[0]: create("UIStroke")({
				Color: Color3.fromRGB(20, 20, 30),
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	});
}
