import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface StatRowProps {
	label: string;
	value: () => string;
	icon?: string;
	layoutOrder?: number;
}

/** Строка «подпись слева, значение справа». */
export function StatRow(props: StatRowProps) {
	const labelX = props.icon !== undefined ? 68 : 20;

	const kids: Record<number, Instance> = {
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cardCorner) }),
		[1]: create("TextLabel")({
			Name: "Label",
			Size: new UDim2(0.5, -labelX, 1, 0),
			Position: UDim2.fromOffset(labelX, 0),
			BackgroundTransparency: 1,
			Text: props.label,
			TextSize: 24,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(215, 220, 245),
			TextXAlignment: Enum.TextXAlignment.Left,
		}),
		[2]: create("TextLabel")({
			Name: "Value",
			Size: new UDim2(0.5, -20, 1, 0),
			Position: new UDim2(0.5, 0, 0, 0),
			BackgroundTransparency: 1,
			Text: props.value,
			TextSize: 28,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 220, 90),
			TextXAlignment: Enum.TextXAlignment.Right,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(40, 25, 0),
				Thickness: Theme.sizes.stroke,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	};

	if (props.icon !== undefined) {
		kids[3] = create("ImageLabel")({
			Name: "Icon",
			Size: UDim2.fromOffset(44, 44),
			Position: new UDim2(0, 12, 0.5, 0),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,
			Image: props.icon,
			ScaleType: Enum.ScaleType.Fit,
		});
	}

	return create("Frame")({
		Name: props.label,
		Size: new UDim2(1, 0, 0, 64),
		BackgroundColor3: Color3.fromRGB(26, 29, 54),
		BorderSizePixel: 0,
		LayoutOrder: props.layoutOrder,
		...kids,
	});
}
