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

/** Модальное окно в стиле симулятора: пружина с отскоком, подъём, проявление и затемнение фона; заголовок по центру, красная кнопка закрытия. */
export function Window(props: WindowProps) {
	const contentKids: Record<number, Instance> = {
		[0]: create("UIListLayout")({
			Padding: new UDim(0, 12),
			SortOrder: Enum.SortOrder.LayoutOrder,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
		}),
	};
	contentKids[1] = create("UIPadding")({
		PaddingTop: new UDim(0.1467, 0),
		PaddingBottom: new UDim(0.02, 0),
		PaddingLeft: new UDim(0.03, 0),
		PaddingRight: new UDim(0.03, 0),
	});
	let i = 2;
	for (const child of props.children) {
		contentKids[i] = child;
		i++;
	}

	// Прогресс открытия 0..1 с пружиной (при открытии слегка перелетает за 1 = отскок).
	// Окно остаётся видимым, пока не доиграет закрытие.
	const [progress] = spring(() => (props.visible() ? 1 : 0), 0.14, 0.72);
	const scale = () => 0.78 + 0.22 * progress();
	const slide = () => (1 - math.clamp(progress(), 0, 1)) * 36;

	const window = create("Frame")({
		Name: props.name,
		Size: props.size,
		Position: () => new UDim2(0.5, 0, 0.5, slide()),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Visible: () => props.visible() || progress() > 0.01,
		Active: true,
		ZIndex: 2,

		[0]: create("UIScale")({ Scale: scale }),

		[1]: create("Frame")({
			Name: "Background",
			Size: UDim2.fromScale(1, 1),
			Position: UDim2.fromScale(0, 0),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BorderSizePixel: 0,
			Active: true,
			ZIndex: 0,

			[0]: create("UICorner")({ CornerRadius: new UDim(0, 24) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(15, 16, 32),
				Thickness: 6,
			}),
			[2]: create("UIGradient")({
				Color: new ColorSequence(Color3.fromRGB(86, 74, 170), Color3.fromRGB(36, 40, 86)),
				Rotation: 90,
			}),
		}),

		[2]: create("TextLabel")({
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

		[3]: SimButton({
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

		[4]: create("Frame")({
			Name: "Content",
			Size: UDim2.fromScale(1, 1),
			Position: UDim2.fromScale(0, 0),
			BackgroundTransparency: 1,
			...contentKids,
		}),
	});

	return window;
}
