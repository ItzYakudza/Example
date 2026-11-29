import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface WindowProps {
	name: string;
	title: string;
	size: UDim2;
	visible: () => boolean;
	onClose: () => void;
	/** Содержимое выстраивается столбиком под заголовком. */
	children: Instance[];
}

/** Модальное окно в стиле симулятора: заголовок, красная кнопка закрытия, столбик содержимого. */
export function Window(props: WindowProps) {
	const contentKids: Record<number, Instance> = {
		[0]: create("UIListLayout")({
			Padding: new UDim(0, 12),
			SortOrder: Enum.SortOrder.LayoutOrder,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
		}),
	};
	let i = 1;
	for (const child of props.children) {
		contentKids[i] = child;
		i++;
	}

	return create("Frame")({
		Name: props.name,
		Size: props.size,
		Position: UDim2.fromScale(0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Color3.fromRGB(38, 42, 74),
		BorderSizePixel: 0,
		Visible: props.visible,
		ZIndex: 10,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 22) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(15, 16, 32),
			Thickness: 5,
			LineJoinMode: Enum.LineJoinMode.Bevel,
		}),

		[2]: create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, -140, 0, 56),
			Position: UDim2.fromOffset(24, 16),
			BackgroundTransparency: 1,
			Text: props.title,
			TextSize: 40,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextXAlignment: Enum.TextXAlignment.Left,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(20, 20, 30),
				Thickness: 4,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

		[3]: create("TextButton")({
			Name: "Close",
			Size: UDim2.fromOffset(52, 52),
			Position: new UDim2(1, -16, 0, 16),
			AnchorPoint: new Vector2(1, 0),
			BackgroundColor3: Color3.fromRGB(235, 70, 70),
			Text: "X",
			TextSize: 28,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			AutoButtonColor: true,
			Activated: () => props.onClose(),

			[0]: create("UICorner")({ CornerRadius: new UDim(0, 14) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(60, 10, 10),
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

		[4]: create("Frame")({
			Name: "Content",
			Size: new UDim2(1, -48, 1, -100),
			Position: UDim2.fromOffset(24, 84),
			BackgroundTransparency: 1,
			...contentKids,
		}),
	});
}
