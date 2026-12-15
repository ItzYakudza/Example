import { TweenService } from "@rbxts/services";
import { cleanup, create, effect, source } from "@rbxts/vide";
import { setWindowOpen } from "client/controllers/WindowEffectsController";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { WINDOW_MOTION } from "client/ui/components/WindowMotion";
import { Theme } from "client/ui/theme/Theme";
import { UiStore } from "client/ui/stores/UiStore";

export interface WindowProps {
	name: string;
	title?: string | (() => string) | Instance | false;
	size: UDim2;
	visible: () => boolean;
	onClose: () => void;
	children?: Instance[];
	/** Replace the standard window background, or pass false to omit it. */
	background?: Instance | false;
	/** Replace the standard close button, or pass false to omit it. */
	close?: Instance | false;
	/** Replace the standard padded content container with a custom body. */
	content?: Instance;
	/** Disable the decorative window shadow. */
	shadow?: boolean;
	active?: boolean;
	instantClose?: () => boolean;
	isFully?: boolean;
}

/** Pop-in: starts at 78% scale, tilts slightly, overshoots, then settles. */
const OPEN_START_SCALE = 0.78;
const OPEN_START_TILT = 2;
const OPEN_OVERSHOOT_GAIN = 0.35;

/** Pop-out: shrinks to 84% before the layer is hidden. */
const CLOSE_END_SCALE = 0.84;

const WINDOW_GRADIENT = new ColorSequence(
	Color3.fromRGB(86, 74, 170),
	Color3.fromRGB(36, 40, 86),
);

function createDefaultBackground(): Frame {
	return create("Frame")({
		Name: "Background",
		Size: UDim2.fromScale(1, 1),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BackgroundTransparency: 0,
		BorderSizePixel: 0,
		Active: true,
		ZIndex: 0,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerWindow) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.strokeStrong }),
		[2]: create("UIGradient")({ Color: WINDOW_GRADIENT, Rotation: 90 }),
	});
}

function createDefaultTitle(title: string | (() => string)): TextLabel {
	return create("TextLabel")({
		Name: "Title",
		Size: new UDim2(1, -130, 0, 76),
		Position: new UDim2(0.5, 0, 0, 4),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundTransparency: 1,
		Text: title,
		TextSize: 50,
		TextWrapped: true,
		FontFace: Theme.fonts.display,
		TextColor3: Color3.fromRGB(255, 255, 255),
		TextXAlignment: Enum.TextXAlignment.Center,
		Rotation: -1.5,
		ZIndex: 2,
		[0]: create("UIStroke")({
			Color: Color3.fromRGB(0, 0, 0),
			Thickness: Theme.sizes.textStrokeStrong + 0.5,
			LineJoinMode: Enum.LineJoinMode.Bevel,
		}),
	});
}

function createDefaultClose(onClose: () => void): Frame {
	return FeatureButton({
		name: "Close",
		text: "X",
		size: UDim2.fromOffset(76, 76),
		position: new UDim2(1, -18, 0, 18),
		anchorPoint: new Vector2(0.5, 0.5),
		gradient: Theme.gradients.windowClose,
		outlineColor: Theme.colors.outline,
		outlineThickness: 3,
		cornerRadius: 12,
		lipHeight: 8,
		hoverScale: 1.12,
		pressScale: 0.86,
		textSize: 44,
		onClick: () => {
			if (!UiStore.isTransitioning()) onClose();
		},
	});
}

export function Window(props: WindowProps) {
	const progress = source(0);
	const opening = source(true);
	const driver = new Instance("NumberValue");
	driver.Value = 0;

	let startTilt = -OPEN_START_TILT;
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

	const driverConnection = driver.Changed.Connect((value) => {
		progress(value);
	});

	effect(() => {
		const isVisible = props.visible();
		const shouldCloseImmediately = props.instantClose?.() ?? false;
		animationGeneration++;

		if (shouldCloseImmediately) {
			stopTween();
			opening(true);
			driver.Value = 0;
			progress(0);
			return;
		}

		if (isVisible) {
			startTilt = math.random() < 0.5 ? -OPEN_START_TILT : OPEN_START_TILT;
			opening(true);
			playTween(1, WINDOW_MOTION.openDuration, Enum.EasingStyle.Back, Enum.EasingDirection.Out);
		} else {
			opening(false);
			playTween(0, WINDOW_MOTION.closeDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.In);
		}
	});

	const instantClosed = () => props.instantClose?.() ?? false;
	const layerVisible = () => !instantClosed() && (props.visible() || progress() > 0.01);

	const windowScale = () => {
		const value = math.max(progress(), 0);

		if (!opening()) {
			return CLOSE_END_SCALE + (1 - CLOSE_END_SCALE) * math.min(value, 1);
		}

		// Amplify only Back.Out's overshoot so the peak reaches roughly 103-104%.
		if (value > 1) return 1 + (value - 1) * OPEN_OVERSHOOT_GAIN;
		return OPEN_START_SCALE + (1 - OPEN_START_SCALE) * value;
	};

	const windowRotation = () => {
		if (!opening()) return 0;
		return startTilt * (1 - math.clamp(progress(), 0, 1));
	};

	effect(() => {
		if (props.visible() && props.isFully) UiStore.setFullyOpen(true);
	});

	const token = {};
	effect(() => {
		setWindowOpen(token, props.visible());
	});

	cleanup(() => {
		animationGeneration++;
		stopTween();
		driverConnection.Disconnect();
		driver.Destroy();
		setWindowOpen(token, false);
	});

	const windowKids: Record<number, Instance> = {};
	let childIndex = 0;

	const background = props.background === false ? undefined : props.background ?? createDefaultBackground();
	if (background) {
		if (background.IsA("GuiObject")) background.ZIndex = 0;
		windowKids[childIndex++] = background;
	}

	let title: Instance | undefined;
	if (props.title !== undefined && props.title !== false) {
		title = typeIs(props.title, "Instance")
			? props.title as Instance
			: createDefaultTitle(props.title as string | (() => string));
	}
	if (title) {
		if (title.IsA("GuiObject")) title.ZIndex = 2;
		windowKids[childIndex++] = title;
	}

	const close = props.close === false ? undefined : props.close ?? createDefaultClose(props.onClose);
	if (close) {
		if (close.IsA("GuiObject")) close.ZIndex = 2;
		windowKids[childIndex++] = close;
	}

	const contentKids: Record<number, Instance> = {};
	const children = props.children ?? [];
	for (let i = 0; i < children.size(); i++) contentKids[i] = children[i];

	const content = props.content ?? create("Frame")({
		Name: "Content",
		Size: new UDim2(1, -48, 1, -100),
		Position: UDim2.fromOffset(24, 88),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ClipsDescendants: false,
		ZIndex: 1,
		...contentKids,
	});
	if (content.IsA("GuiObject")) content.ZIndex = 1;
	windowKids[childIndex++] = content;

	windowKids[childIndex++] = create("UIScale")({
		Name: "WindowRevealScale",
		Scale: windowScale,
	});

	const window = create("Frame")({
		Name: props.name,
		Size: props.size,
		Position: UDim2.fromScale(0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		Rotation: windowRotation,
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Active: props.active ?? true,
		ZIndex: 1,
		...windowKids,
	});

	if (props.shadow !== false) {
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

		const shadowTarget = background && background.IsA("Frame") ? background : window;
		shadow.Parent = shadowTarget;
	}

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
