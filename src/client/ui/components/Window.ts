import { tween } from "client/ui/utils/tween";
import { cleanup, create, effect, source } from "@rbxts/vide";
import { setWindowOpen } from "client/controllers/WindowEffectsController";
import { SimButton } from "client/ui/components/SimButton";
import { Theme } from "client/ui/theme/Theme";
import { UiStore } from "client/ui/stores/UiStore";

export interface WindowProps {
	name: string;
	title: string;
	size: UDim2;
	visible: () => boolean;
	onClose: () => void;
	/** Содержимое выстраивается столбиком под заголовком. */
	children: Instance[];
	backgroundTransparency?: number;
	active?: boolean;
	backgroundActive?: boolean;
	instantClose?: () => boolean;
	/** Hides the surrounding HUD and non-window UI while this window is active. */
	isFully?: boolean;
}

/** Модальное окно в стиле симулятора: плавное TweenService-появление, подъём и затемнение фона; заголовок по центру, красная кнопка закрытия. */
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
	const [tweenProgress] = tween(() => (props.visible() ? 1 : 0), Theme.motion.windowAnimationSpeed, 0.62);
	effect(() => {
		if (props.isFully) UiStore.setFullyOpen(props.visible() || progress() > 0.01);
	});
	const instantClosed = source(false);
	effect(() => {
		if (props.visible()) instantClosed(false);
		else if (props.instantClose?.()) instantClosed(true);
	});
	const progress = () => (instantClosed() ? 0 : tweenProgress());
	const scale = () => 0.78 + 0.22 * progress();
	const slide = () => (1 - math.clamp(progress(), 0, 1)) * 36;

	const token = {};
	effect(() => setWindowOpen(token, props.visible()));
	cleanup(() => setWindowOpen(token, false));

	const window = create("Frame")({
		Name: props.name,
		Size: props.size,
		Position: () => new UDim2(0.5, 0, 0.5, slide()),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Active: props.active ?? true,
		ZIndex: 110,

		[0]: create("UIScale")({ Scale: scale }),

		[1]: create("Frame")({
			Name: "Background",
			Size: UDim2.fromScale(1, 1),
			Position: UDim2.fromScale(0, 0),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BackgroundTransparency: props.backgroundTransparency ?? 0,
			BorderSizePixel: 0,
			Active: props.backgroundActive ?? true,
			ZIndex: 0,

			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerWindow) }),
			[1]: create("UIStroke")({
				Color: Theme.colors.outline,
				Thickness: Theme.sizes.strokeStrong,
			}),
			[2]: create("UIGradient")({
				Color: new ColorSequence(Theme.colors.windowTop, Theme.colors.windowBottom),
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
			TextSize: Theme.sizes.windowTitleText,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			Rotation: -1.5,

			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: 3,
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
			strokeColor: Theme.colors.outline,
			textSize: 30,
			disabled: UiStore.isTransitioning,
			onClick: () => props.onClose(),
		}),

		[4]: create("Frame")({
			Name: "Content",
			Size: new UDim2(1, -48, 1, -100),
			Position: UDim2.fromOffset(24, 88),
			BackgroundTransparency: 1,
			...contentKids,
		}),
	});

	for (const descendant of window.GetDescendants()) {
		if (descendant.IsA("GuiObject")) descendant.ZIndex += 110;
	}

	const shadow = new Instance("UIShadow") as Instance & {
		BlurRadius: UDim;
		Color: Color3;
		Offset: UDim2;
		Spread: UDim2;
		Transparency: number;
	};
	shadow.BlurRadius = new UDim(0, 28);
	shadow.Color = Color3.fromRGB(0, 0, 0);
	shadow.Offset = UDim2.fromOffset(0, 14);
	shadow.Spread = UDim2.fromOffset(16, 16);
	shadow.Transparency = 0.28;
	const background = window.FindFirstChild("Background");
	shadow.Parent = background && background.IsA("Frame") ? background : window;

	return create("Frame")({
		Name: props.name + "Layer",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Active: false,
		Visible: () => props.visible() || progress() > 0.01,
		ZIndex: 1,
		[0]: create("Frame")({
			Name: "DimOverlay",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(0, 0, 0),
			BackgroundTransparency: () => 1 - math.clamp(progress(), 0, 1) * 0.58,
			BorderSizePixel: 0,
			Active: false,
			ZIndex: 100,
		}),
		[1]: window,
	});
}
