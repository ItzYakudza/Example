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
	let i = 1;
	for (const child of props.children) {
		contentKids[i] = child;
		i++;
	}

	// Прогресс открытия 0..1 с пружиной (при открытии слегка перелетает за 1 = отскок).
	// Окно остаётся видимым, пока не доиграет закрытие.
	const [progress] = spring(() => (props.visible() ? 1 : 0), 0.14, 0.72);
	const shown = () => props.visible() || progress() > 0.01;
	const scale = () => 0.78 + 0.22 * progress();
	const fade = () => 1 - math.clamp(progress() * 1.6, 0, 1);
	const slide = () => (1 - math.clamp(progress(), 0, 1)) * 36;

	const window = create("CanvasGroup")({
		Name: props.name,
		Size: props.size,
		Position: () => new UDim2(0.5, 0, 0.5, slide()),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		GroupTransparency: fade,
		Active: true,
		ZIndex: 2,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 24) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(15, 16, 32),
			Thickness: 6,
		}),
		[2]: create("UIGradient")({
			Color: new ColorSequence(Color3.fromRGB(86, 74, 170), Color3.fromRGB(36, 40, 86)),
			Rotation: 90,
		}),
		[3]: create("UIScale")({ Scale: scale }),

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

	// Затемнённый фон: клик мимо окна закрывает его. Плавно проявляется вместе с окном.
	return create("Frame")({
		Name: `${props.name}Layer`,
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		Visible: shown,
		ZIndex: 10,

		[0]: create("TextButton")({
			Name: "Backdrop",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(6, 7, 20),
			BackgroundTransparency: () => 1 - 0.55 * math.clamp(progress(), 0, 1),
			BorderSizePixel: 0,
			Text: "",
			AutoButtonColor: false,
			Active: true,
			ZIndex: 1,
			Activated: () => {
				if (props.visible()) props.onClose();
			},
		}),
		[1]: window,
	});
}
