import { create, spring } from "@rbxts/vide";
import { SimButton } from "client/ui/components/SimButton";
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

/** Модальное окно в стиле симулятора: появляется с пружиной, заголовок по центру, красная кнопка закрытия. */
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

	// Пока окно скрыто, пружина стоит на 0.85, при открытии разгоняется до 1 с лёгким отскоком
	const [openScale] = spring(() => (props.visible() ? 1 : 0.85), 0.12, 0.65);

	return create("Frame")({
		Name: props.name,
		Size: props.size,
		Position: UDim2.fromScale(0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		Visible: props.visible,
		ZIndex: 10,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 24) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(15, 16, 32),
			Thickness: 6,
			LineJoinMode: Enum.LineJoinMode.Bevel,
		}),
		[2]: create("UIGradient")({
			Color: new ColorSequence(Color3.fromRGB(86, 74, 170), Color3.fromRGB(36, 40, 86)),
			Rotation: 90,
		}),
		[3]: create("UIScale")({ Scale: openScale }),

		[4]: create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, -160, 0, 64),
			Position: new UDim2(0.5, 0, 0, 12),
			AnchorPoint: new Vector2(0.5, 0),
			BackgroundTransparency: 1,
			Text: props.title,
			TextSize: 50,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			Rotation: -1.5,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(20, 20, 30),
				Thickness: 6,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

		[5]: SimButton({
			name: "Close",
			text: "X",
			size: UDim2.fromOffset(56, 56),
			position: new UDim2(1, -16, 0, 16),
			anchorPoint: new Vector2(1, 0),
			color: Color3.fromRGB(235, 70, 70),
			strokeColor: Color3.fromRGB(60, 10, 10),
			textSize: 30,
			onClick: () => props.onClose(),
		}),

		[6]: create("Frame")({
			Name: "Content",
			Size: new UDim2(1, -48, 1, -100),
			Position: UDim2.fromOffset(24, 88),
			BackgroundTransparency: 1,
			...contentKids,
		}),
	});
}
