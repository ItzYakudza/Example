import { TweenService } from "@rbxts/services";
import { cleanup, create, effect, source } from "@rbxts/vide";
import { setWindowOpen } from "client/controllers/WindowEffectsController";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Theme } from "client/ui/theme/Theme";
import { UiStore } from "client/ui/stores/UiStore";

export interface WindowProps {
	name: string;
	title: string | (() => string);
	size: UDim2;
	visible: () => boolean;
	onClose: () => void;
	children: Instance[];
	backgroundTransparency?: number;
	active?: boolean;
	backgroundActive?: boolean;
	instantClose?: () => boolean;
	isFully?: boolean;
	headerColor?: Color3;
	titleTextSize?: number;
	backgroundColor?: Color3;
	backgroundGradient?: ColorSequence;
	backgroundVisible?: boolean;
	titlePosition?: UDim2;
	titleSize?: UDim2;
	titleAnchorPoint?: Vector2;
	titleTextSize?: number;
	titleTextColor?: Color3;
	titleTextXAlignment?: Enum.TextXAlignment;
	titleRotation?: number;
	titleStrokeColor?: Color3;
	titleStrokeThickness?: number;
	titleZIndex?: number;
	closePosition?: UDim2;
	closeSize?: UDim2;
	closeAnchorPoint?: Vector2;
	closeTextSize?: number;
	closeOutlineThickness?: number;
	closeCornerRadius?: number;
	closeLipHeight?: number;
	closeHoverScale?: number;
	closePressScale?: number;
	closeZIndex?: number;
	contentPosition?: UDim2;
	contentSize?: UDim2;
	contentLayout?: boolean;
	contentPadding?: number;
	contentHorizontalAlignment?: Enum.HorizontalAlignment;
	contentVerticalAlignment?: Enum.VerticalAlignment;
	contentClipsDescendants?: boolean;
}

export function Window(props: WindowProps) {
	const contentKids: Record<number, Instance> = {};
	if (props.contentLayout !== false) {
		contentKids[0] = create("UIListLayout")({
			Padding: new UDim(0, props.contentPadding ?? Theme.sizes.padding),
			SortOrder: Enum.SortOrder.LayoutOrder,
			HorizontalAlignment: props.contentHorizontalAlignment ?? Enum.HorizontalAlignment.Center,
			VerticalAlignment: props.contentVerticalAlignment ?? Enum.VerticalAlignment.Top,
		});
	}
	let i = 1;
	for (const child of props.children) {
		contentKids[i] = child;
		i++;
	}

	const progress = source(0);
	const driver = new Instance("NumberValue");
	driver.Value = 0;
	let activeTween: Tween | undefined;
	let completedConnection: RBXScriptConnection | undefined;
	let animationGeneration = 0;

	const stopTween = () => {
		completedConnection?.Disconnect();
		completedConnection = undefined;
		if (activeTween) {
			activeTween.Cancel();
			activeTween.Destroy();
			activeTween = undefined;
		}
	};

	const playTween = (
		target: number,
		duration: number,
		style: Enum.EasingStyle,
		direction: Enum.EasingDirection,
		onComplete?: () => void,
	) => {
		stopTween();
		const generation = animationGeneration;
		const nextTween = TweenService.Create(
			driver,
			new TweenInfo(duration, style, direction),
			{ Value: target },
		);
		activeTween = nextTween;
		completedConnection = nextTween.Completed.Connect((state) => {
			if (activeTween !== nextTween) return;
			completedConnection?.Disconnect();
			completedConnection = undefined;
			activeTween = undefined;
			nextTween.Destroy();
			if (state !== Enum.PlaybackState.Completed || generation !== animationGeneration) return;
			driver.Value = target;
			onComplete?.();
		});
		nextTween.Play();
	};

	const driverConnection = driver.Changed.Connect((value) => progress(value));

	effect(() => {
		const isVisible = props.visible();
		const shouldCloseImmediately = props.instantClose?.() ?? false;
		animationGeneration++;

		if (shouldCloseImmediately) {
			stopTween();
			driver.Value = 0;
			progress(0);
			return;
		}

		if (isVisible) {
			playTween(1.12, Theme.motion.windowOpenDuration, Enum.EasingStyle.Quart, Enum.EasingDirection.Out, () => {
				playTween(1, Theme.motion.windowBounceSettleDuration, Enum.EasingStyle.Exponential, Enum.EasingDirection.Out);
			});
		} else {
			playTween(0, Theme.motion.windowCloseDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
		}
	});

	const instantClosed = () => props.instantClose?.() ?? false;
	const layerVisible = () => !instantClosed() && (props.visible() || progress() > 0.01);
	const scale = () => 0.76 + 0.24 * progress();
	const slide = () => (1 - math.clamp(progress(), 0, 1)) * 18;

	effect(() => {
		if (props.visible() && props.isFully) UiStore.setFullyOpen(true);
	});
	const token = {};
	effect(() => {
		if (props.visible()) setWindowOpen(token, true);
		else if (progress() <= 0.01) setWindowOpen(token, false);
	});
	cleanup(() => {
		animationGeneration++;
		stopTween();
		driverConnection.Disconnect();
		driver.Destroy();
		setWindowOpen(token, false);
	});

	const window = create("Frame")({
		Name: props.name,
		Size: props.size,
		Position: () => new UDim2(0.5, 0, 0.5, slide()),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Active: props.active ?? true,
		ZIndex: Theme.layers.window,
		[0]: create("UIScale")({ Scale: scale }),
		[1]: create("Frame")({
			Name: "Background",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: props.backgroundColor ?? Color3.fromRGB(255, 255, 255),
			BackgroundTransparency: props.backgroundTransparency ?? 0,
			BorderSizePixel: 0,
			Visible: props.backgroundVisible ?? true,
			Active: props.backgroundActive ?? true,
			ZIndex: 0,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerWindow) }),
			[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.strokeStrong }),
			[2]: create("UIGradient")({
				Color: props.backgroundGradient ?? new ColorSequence(Theme.colors.windowTop, Theme.colors.windowBottom),
				Rotation: 90,
			}),
		}),
		[2]: create("Frame")({
			Name: "Header",
			Size: new UDim2(1, 0, 0, 68),
			BackgroundColor3: props.headerColor ?? Color3.fromRGB(255, 255, 255),
			BackgroundTransparency: props.headerColor !== undefined ? 0 : 1,
			BorderSizePixel: 0,
			Visible: props.headerColor !== undefined,
			ZIndex: 1,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerWindow) }),
			[1]: create("Frame")({
				Name: "HeaderMask",
				Size: new UDim2(1, 0, 0, 20),
				Position: UDim2.fromScale(0, 1),
				AnchorPoint: new Vector2(0, 1),
				BackgroundColor3: props.headerColor ?? Color3.fromRGB(255, 255, 255),
				BorderSizePixel: 0,
				ZIndex: 1,
			}),
		}),
		[3]: create("TextLabel")({
			Name: "Title",
			Size: props.titleSize ?? new UDim2(1, -130, 0, 76),
			Position: props.titlePosition ?? new UDim2(0.5, 0, 0, 4),
			AnchorPoint: props.titleAnchorPoint ?? new Vector2(0.5, 0),
			BackgroundTransparency: 1,
			Text: props.title,
			TextSize: props.titleTextSize ?? Theme.sizes.windowTitleText,
			TextWrapped: true,
			FontFace: Theme.fonts.display,
			TextColor3: props.titleTextColor ?? Color3.fromRGB(255, 255, 255),
			TextXAlignment: props.titleTextXAlignment ?? Enum.TextXAlignment.Center,
			Rotation: props.titleRotation ?? -1.5,
			ZIndex: props.titleZIndex ?? 3,
			[0]: create("UIStroke")({
				Color: props.titleStrokeColor ?? Color3.fromRGB(0, 0, 0),
				Thickness: props.titleStrokeThickness ?? Theme.sizes.textStrokeStrong + 0.5,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
		[4]: FeatureButton({
			name: "Close",
			text: "X",
			size: props.closeSize ?? UDim2.fromOffset(76, 76),
			position: props.closePosition ?? new UDim2(1, -18, 0, 18),
			anchorPoint: props.closeAnchorPoint ?? new Vector2(0.5, 0.5),
			gradient: Theme.gradients.windowClose,
			outlineColor: Theme.colors.outline,
			outlineThickness: props.closeOutlineThickness ?? 3,
			cornerRadius: props.closeCornerRadius ?? 12,
			lipHeight: props.closeLipHeight ?? 8,
			hoverScale: props.closeHoverScale ?? 1.12,
			pressScale: props.closePressScale ?? 0.86,
			textSize: props.closeTextSize ?? 44,
			zIndex: props.closeZIndex ?? 10,
			onClick: () => {
				if (!UiStore.isTransitioning()) props.onClose();
			},
		}),
		[5]: create("Frame")({
			Name: "Content",
			Size: props.contentSize ?? new UDim2(1, -48, 1, -100),
			Position: props.contentPosition ?? UDim2.fromOffset(24, 88),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			ClipsDescendants: props.contentClipsDescendants ?? false,
			ZIndex: 2,
			...contentKids,
		}),
	});

	for (const descendant of window.GetDescendants()) {
		if (descendant.IsA("GuiObject")) descendant.ZIndex += Theme.layers.window;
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
		Visible: layerVisible,
		ZIndex: 1,
		[0]: create("Frame")({
			Name: "DimOverlay",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(0, 0, 0),
			BackgroundTransparency: () => 1 - math.clamp(progress(), 0, 1) * 0.58,
			BorderSizePixel: 0,
			Active: false,
			ZIndex: Theme.layers.modalOverlay,
		}),
		[1]: window,
	});
}
