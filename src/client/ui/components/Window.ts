import { TweenService } from "@rbxts/services";
import { cleanup, create, effect, source } from "@rbxts/vide";
import { setWindowOpen } from "client/controllers/WindowEffectsController";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { WINDOW_MOTION } from "client/ui/components/WindowMotion";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { UiStore } from "client/ui/stores/UiStore";
import { SoundController } from "client/controllers/SoundController";

export interface WindowProps {
	name: string;
	title?: string | (() => string) | Instance | false;
	icon?: string | Instance;
	accent?: Color3;
	size: UDim2;
	visible: () => boolean;
	onClose: () => void;
	children?: Instance[];
	/** Replace the standard window background, or pass false to omit it. */
	background?: Instance | false;
	/** Set a solid color on the standard window background. */
	backgroundColor?: Color3;
	/** Replace the standard close button, or pass false to omit it. */
	close?: Instance | false;
	/** Replace the standard padded content container with a custom body. */
	content?: Instance;
	/** Override the standard content container bounds. */
	contentSize?: UDim2;
	contentPosition?: UDim2;
	/** Disable the decorative window shadow. */
	shadow?: boolean;
	active?: boolean;
	instantClose?: () => boolean;
	isFully?: boolean;
}

/** Pop-in starts slightly smaller; Back.Out supplies the overshoot. */
const OPEN_START_SCALE = 0.78;

/** Pop-out shrinks to 84% before the layer is hidden. */
const CLOSE_END_SCALE = 0.84;

function createDefaultBackground(color?: Color3): Frame {
	return create("Frame")({
		Name: "Background",
		Size: UDim2.fromScale(1, 1),
		BackgroundColor3: color ?? Theme.colors.paper,
		BorderSizePixel: 0,
		Active: true,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerWindow) }),
		[1]: create("UIStroke")({ Color: Theme.colors.ink, Thickness: Theme.sizes.strokeStrong }),
	});
}

function createDefaultTitle(title: string | (() => string), icon: WindowProps["icon"], accent: Color3): Frame {
	const art = typeIs(icon, "string")
		? create("ImageLabel")({
			Name: "Icon",
			Size: UDim2.fromOffset(84, 84),
			BackgroundTransparency: 1,
			Image: icon,
			ScaleType: Enum.ScaleType.Fit,
		})
		: icon;
	const inset = art ? 82 : 22;
	const sparkle = (x: number, y: number, size: number) => create("ImageLabel")({
		Name: "Sparkle",
		BackgroundTransparency: 1,
		Size: UDim2.fromOffset(size, size),
		Position: new UDim2(1, -x, 0, y),
		AnchorPoint: new Vector2(0.5, 0.5),
		Image: Assets.shinyStar,
		ScaleType: Enum.ScaleType.Fit,
	});
	return create("Frame")({
		Name: "Ribbon",
		Size: new UDim2(1, -20, 0, 56),
		Position: UDim2.fromOffset(10, 10),
		BackgroundColor3: Theme.colors.paper,
		BorderSizePixel: 0,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cardCorner) }),
		[1]: create("UIStroke")({ Color: Theme.colors.ink, Thickness: Theme.sizes.stroke }),
		[2]: create("UIGradient")({
			Color: new ColorSequence([
				new ColorSequenceKeypoint(0, accent.Lerp(Theme.colors.paper, 0.55)),
				new ColorSequenceKeypoint(0.46, accent.Lerp(Theme.colors.paper, 0.12)),
				new ColorSequenceKeypoint(0.5, accent),
				new ColorSequenceKeypoint(1, accent.Lerp(Theme.colors.ink, 0.16)),
			]),
			Rotation: 90,
		}),
		[3]: create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, -inset - 145, 1, -4),
			Position: UDim2.fromOffset(inset, 1),
			BackgroundTransparency: 1,
			Text: title,
			TextScaled: true,
			FontFace: Theme.fonts.display,
			TextColor3: Theme.colors.paper,
			TextXAlignment: Enum.TextXAlignment.Left,
			[0]: create("UITextSizeConstraint")({ MaxTextSize: 46 }),
			[1]: create("UIStroke")({
				Color: Theme.colors.ink,
				Thickness: Theme.sizes.strokeStrong,
				LineJoinMode: Enum.LineJoinMode.Round,
			}),
		}),
		[4]: sparkle(117, 18, 19),
		[5]: sparkle(94, 31, 32),
		[6]: sparkle(68, 16, 13),
		[7]: art ? create("Frame")({
			Name: "Emblem",
			Size: UDim2.fromOffset(84, 84),
			Position: UDim2.fromOffset(-14, -16),
			Rotation: typeIs(icon, "string") ? -8 : 0,
			BackgroundTransparency: 1,
			[0]: art,
		}) : undefined,
	});
}

function createDefaultClose(onClose: () => void): Frame {
	const button = FeatureButton({
		name: "Close",
		text: "X",
		size: UDim2.fromOffset(72, 72),
		position: new UDim2(1, -21, 0, 19),
		anchorPoint: new Vector2(0.5, 0.5),
		gradient: Theme.gradients.red,
		outlineColor: Theme.colors.ink,
		outlineThickness: Theme.sizes.strokeStrong,
		cornerRadius: Theme.sizes.cardCorner,
		lipHeight: 8,
		hoverScale: 1.12,
		pressScale: 0.86,
		textSize: 44,
		onClick: () => {
			if (!UiStore.isTransitioning()) onClose();
		},
	});
	button.Rotation = 7;
	return button;
}

export function Window(props: WindowProps) {
	const isAnimating = source(false);
	const revealScale = create("UIScale")({
		Name: "WindowRevealScale",
		Scale: 0,
	});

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
			revealScale,
			new TweenInfo(duration, style, direction),
			{ Scale: target },
		);

		activeTween = nextTween;
		completedConnection = nextTween.Completed.Connect((state) => {
			if (activeTween !== nextTween) return;

			completedConnection?.Disconnect();
			completedConnection = undefined;
			activeTween = undefined;
			nextTween.Destroy();

			if (state !== Enum.PlaybackState.Completed || generation !== animationGeneration) return;
			revealScale.Scale = target;
			onComplete?.();
		});
		nextTween.Play();
	};

	effect(() => {
		const isVisible = props.visible();
		const shouldCloseImmediately = props.instantClose?.() ?? false;
		animationGeneration++;

		if (shouldCloseImmediately) {
			stopTween();
			revealScale.Scale = 0;
			isAnimating(false);
			return;
		}

		if (isVisible) {
			revealScale.Scale = OPEN_START_SCALE;
			isAnimating(true);
			playTween(1, WINDOW_MOTION.openDuration, Enum.EasingStyle.Back, Enum.EasingDirection.Out, () => {
				isAnimating(false);
			});
		} else if (revealScale.Scale > 0.01 && math.abs(revealScale.Scale - CLOSE_END_SCALE) > 0.001) {
			isAnimating(true);
			playTween(CLOSE_END_SCALE, WINDOW_MOTION.closeDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.In, () => {
				isAnimating(false);
			});
		} else {
			stopTween();
			isAnimating(false);
		}
	});

	const instantClosed = () => props.instantClose?.() ?? false;
	const layerVisible = () => !instantClosed() && (props.visible() || isAnimating());

	effect(() => {
		if (props.visible() && props.isFully) UiStore.setFullyOpen(true);
	});

	const token = {};
	let soundWasOpen = false;
	effect(() => {
		const isOpen = props.visible();
		const isInstantlyClosed = props.instantClose?.() ?? false;
		const shouldBeOpen = isOpen && !isInstantlyClosed;
		if (shouldBeOpen !== soundWasOpen && !isInstantlyClosed) {
			SoundController.play(shouldBeOpen ? "WINDOW_OPEN" : "WINDOW_CLOSE");
		}
		soundWasOpen = shouldBeOpen;
		setWindowOpen(token, shouldBeOpen);
	});

	cleanup(() => {
		animationGeneration++;
		stopTween();
		setWindowOpen(token, false);
	});

	const windowKids: Record<number, Instance> = {};
	let childIndex = 0;

	const accent = props.accent ?? Theme.colors.lagoon;
	if (props.shadow !== false && props.background !== false) {
		windowKids[childIndex++] = create("Frame")({
			Name: "Rim",
			Size: UDim2.fromScale(1, 1),
			Position: UDim2.fromOffset(0, 10),
			BackgroundColor3: accent.Lerp(Theme.colors.ink, 0.34),
			BorderSizePixel: 0,
			ZIndex: 0,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerWindow) }),
			[1]: create("UIStroke")({ Color: Theme.colors.ink, Thickness: Theme.sizes.strokeStrong }),
		});
	}

	const background = props.background === false ? undefined : props.background ?? createDefaultBackground(props.backgroundColor);
	if (background) {
		if (background.IsA("GuiObject")) background.ZIndex = 1;
		windowKids[childIndex++] = background;
	}

	let title: Instance | undefined;
	if (props.title !== undefined && props.title !== false) {
		title = typeIs(props.title, "Instance")
			? props.title as Instance
			: createDefaultTitle(props.title as string | (() => string), props.icon, accent);
	}
	if (title) {
		if (title.IsA("GuiObject")) title.ZIndex = 3;
		windowKids[childIndex++] = title;
	}

	const close = props.close === false ? undefined : props.close ?? createDefaultClose(props.onClose);
	if (close) {
		if (close.IsA("GuiObject")) close.ZIndex = 4;
		windowKids[childIndex++] = close;
	}

	const contentKids: Record<number, Instance> = {};
	const children = props.children ?? [];
	for (let i = 0; i < children.size(); i++) contentKids[i] = children[i];

	const content = props.content ?? create("Frame")({
		Name: "Content",
		Size: props.contentSize ?? new UDim2(1, -48, 1, -100),
		Position: props.contentPosition ?? UDim2.fromOffset(24, 88),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ClipsDescendants: false,
		ZIndex: 1,
		...contentKids,
	});
	if (content.IsA("GuiObject")) content.ZIndex = 2;
	windowKids[childIndex++] = content;

	windowKids[childIndex++] = revealScale;

	const window = create("Frame")({
		Name: props.name,
		Size: props.size,
		Position: UDim2.fromScale(0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Active: props.active ?? true,
		ZIndex: 1,
		...windowKids,
	});

	return create("Frame")({
		Name: props.name + "Layer",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Active: false,
		Visible: layerVisible,
		[0]: window,
	});
}
