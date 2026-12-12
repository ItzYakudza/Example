import { TweenService, UserInputService } from "@rbxts/services";
import { cleanup, create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";
import { centeredAnchorPosition } from "client/ui/utils/buttonAnimation";

const STYLE = {
	LipHeight: 6,
	LipDarken: 0.52,
	OutlineThickness: 2.5,
	DisabledGradient: new ColorSequence(Color3.fromRGB(145, 148, 165), Color3.fromRGB(115, 118, 135)),
	ShineTransparency: 0.75,
	ShineWidth: 0.26,
	ShineTilt: 20,
	ShineSeconds: 0.7,
	ShineEveryS: 2.4,
	IconPadding: 10,
	DefaultIconSize: 30,
	DefaultTextSize: 30,
	TweenDuration: Theme.motion.buttonAnimationDuration,
} as const;

const WHITE = Color3.fromRGB(255, 255, 255);
const BLACK = Color3.fromRGB(0, 0, 0);
const DEFAULT_GRADIENT = new ColorSequence(Color3.fromRGB(128, 245, 25), Color3.fromRGB(110, 225, 18));

export interface FeatureButtonProps {
	name?: string;
	text?: string | (() => string);
	icon?: string;
	iconSize?: number;
	size: UDim2;
	position?: UDim2;
	anchorPoint?: Vector2;
	lipHeight?: number;
	outlineColor?: Color3 | (() => Color3);
	outlineThickness?: number;
	hoverScale?: number;
	pressScale?: number;
	faceTransparency?: number;
	gradient?: ColorSequence | (() => ColorSequence);
	textSize?: number;
	textScaled?: boolean;
	cornerRadius?: number;
	layoutOrder?: number;
	zIndex?: number;
	disabled?: () => boolean;
	visible?: () => boolean;
	shine?: boolean;
	content?: Instance;
	onPressStart?: (input: InputObject) => void;
	onPressEnd?: (input?: InputObject) => void;
	onHoverChange?: (hovered: boolean) => void;
	onClick: () => void;
}

function firstColor(sequence: ColorSequence): Color3 {
	return sequence.Keypoints[0].Value;
}

function lastColor(sequence: ColorSequence): Color3 {
	const keypoints = sequence.Keypoints;
	return keypoints[keypoints.size() - 1].Value;
}

export function FeatureButton(props: FeatureButtonProps) {
	const isDisabled = () => props.disabled?.() ?? false;
	const rawGradient = (): ColorSequence => {
		if (isDisabled()) return STYLE.DisabledGradient;
		const gradient = props.gradient;
		if (typeIs(gradient, "function")) return gradient();
		return gradient ?? DEFAULT_GRADIENT;
	};

	const faceGradient = (): ColorSequence => {
		const seq = rawGradient();
		const top = firstColor(seq).Lerp(lastColor(seq), 0.35);
		const bottom = lastColor(seq);
		return new ColorSequence(top, bottom);
	};

	const outlineColor = (): Color3 => {
		const color = props.outlineColor;
		return typeIs(color, "function") ? color() : color ?? Theme.colors.outline;
	};
	const zIndex = props.zIndex ?? 1;
	const cornerPx = props.cornerRadius ?? math.min(12, Theme.sizes.cornerButton);
	const radius = new UDim(0, cornerPx);
	const innerRadius = new UDim(0, math.max(4, cornerPx - 1));
	const lip = props.lipHeight ?? STYLE.LipHeight;
	const iconSize = props.iconSize ?? STYLE.DefaultIconSize;
	const hasIcon = props.icon !== undefined;
	const textInset = hasIcon ? iconSize + STYLE.IconPadding * 2 : 0;

	let isHovered = false;
	let isPointerDown = false;
	let isMousePointerDown = false;
	let activeTweens: Tween[] = [];
	let bodyScale: UIScale;
	let scaleTween: Tween | undefined;
	let scaleTarget = 1;

	const playHoverScale = (target: number) => {
		if (scaleTarget === target) return;
		scaleTarget = target;
		scaleTween?.Cancel();
		scaleTween = TweenService.Create(
			bodyScale,
			new TweenInfo(STYLE.TweenDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Scale: target },
		);
		scaleTween.Play();
	};

	const playState = (offset: number) => {
		for (const tween of activeTweens) tween.Cancel();
		activeTweens = [];

		const info = new TweenInfo(STYLE.TweenDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
		const bodyTween = TweenService.Create(bodyFrame, info, { Size: new UDim2(1, 0, 1, -offset) });
		const buttonTween = TweenService.Create(faceButton, info, { Size: new UDim2(1, 0, 1, -(lip - offset)) });
		const buttonPositionTween = TweenService.Create(faceButton, info, { Position: new UDim2(0.5, 0, 0.5, -(lip - offset) / 2) });

		activeTweens.push(bodyTween, buttonTween, buttonPositionTween);
		bodyTween.Play();
		buttonTween.Play();
		buttonPositionTween.Play();
	};

	const updateVisualState = () => {
		if (isDisabled()) {
			playHoverScale(1);
			playState(0);
			return;
		}

		// Hover scales the button without changing its lower lip.
		// While the mouse is held, only the lip follows pointer enter/leave.
		playHoverScale(!isPointerDown && isHovered ? (props.hoverScale ?? 1.04) : 1);

		if (isPointerDown && (!isMousePointerDown || isHovered)) {
			playState(lip);
		} else {
			playState(0);
		}
	};

	const releaseConnection = UserInputService.InputEnded.Connect((input) => {
		if (!isPointerDown) return;
		if (
			input.UserInputType === Enum.UserInputType.MouseButton1 ||
			input.UserInputType === Enum.UserInputType.Touch
		) {
			isPointerDown = false;
			isMousePointerDown = false;
			updateVisualState();
			props.onPressEnd?.(input);
		}
	});
	cleanup(() => {
		releaseConnection.Disconnect();
		for (const tween of activeTweens) tween.Cancel();
		scaleTween?.Cancel();
	});

	const content = props.content ?? create("Frame")({
		Name: "Content",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		ZIndex: zIndex + 4,
		...(hasIcon
			? {
				0: create("ImageLabel")({
					Name: "Icon",
					Size: UDim2.fromOffset(iconSize, iconSize),
					Position: new UDim2(0, STYLE.IconPadding, 0.5, 0),
					AnchorPoint: new Vector2(0, 0.5),
					BackgroundTransparency: 1,
					Image: props.icon ?? "",
					ScaleType: Enum.ScaleType.Fit,
					ZIndex: zIndex + 4,
				}),
			}
			: {}),
		1: create("TextLabel")({
			Name: "Text",
			Size: new UDim2(1, -textInset, 1, 0),
			Position: UDim2.fromOffset(textInset, 0),
			BackgroundTransparency: 1,
			Text: props.text ?? "",
			TextSize: props.textSize ?? STYLE.DefaultTextSize,
			TextScaled: props.textScaled ?? false,
			TextWrapped: props.textScaled ?? false,
			TextXAlignment: Enum.TextXAlignment.Center,
			TextYAlignment: Enum.TextYAlignment.Center,
			FontFace: Theme.fonts.display,
			TextColor3: WHITE,
			ZIndex: zIndex + 4,
			0: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Round,
			}),
		}),
	});

	let shine: Frame | undefined;
	if (props.shine === true) {
		const bar = create("Frame")({
			Name: "ShineBar",
			Size: UDim2.fromScale(STYLE.ShineWidth, 1.8),
			Position: UDim2.fromScale(-0.3, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			Rotation: STYLE.ShineTilt,
			BackgroundColor3: WHITE,
			BackgroundTransparency: STYLE.ShineTransparency,
			BorderSizePixel: 0,
			ZIndex: zIndex + 3,
		}) as Frame;
		const sweep = TweenService.Create(
			bar,
			new TweenInfo(STYLE.ShineSeconds, Enum.EasingStyle.Quad, Enum.EasingDirection.InOut, -1, false, STYLE.ShineEveryS),
			{ Position: UDim2.fromScale(1.3, 0.5) },
		);
		sweep.Play();
		cleanup(() => sweep.Cancel());
		shine = create("Frame")({
			Name: "Shine",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			ClipsDescendants: true,
			Visible: () => !isDisabled(),
			ZIndex: zIndex + 3,
			0: bar,
		}) as Frame;
	}

	const faceButton = create("TextButton")({
		Name: "Button",
		Size: new UDim2(1, 0, 1, -lip),
		Position: new UDim2(0.5, 0, 0.5, -lip / 2),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: WHITE,
		BackgroundTransparency: props.faceTransparency ?? 0,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Active: true,
		Selectable: true,
		ZIndex: zIndex + 1,

		Activated: () => {
			if (!isDisabled()) props.onClick();
		},
		MouseEnter: () => {
			isHovered = true;
			updateVisualState();
			props.onHoverChange?.(true);
		},
		MouseLeave: () => {
			isHovered = false;
			updateVisualState();
			props.onHoverChange?.(false);
		},
		InputBegan: (input: InputObject) => {
			if (isDisabled()) return;
			if (input.UserInputType !== Enum.UserInputType.MouseButton1 && input.UserInputType !== Enum.UserInputType.Touch) return;
			isPointerDown = true;
			isMousePointerDown = input.UserInputType === Enum.UserInputType.MouseButton1;
			updateVisualState();
			props.onPressStart?.(input);
		},
		MouseButton1Up: () => {
			if (!isPointerDown) return;
			isPointerDown = false;
			isMousePointerDown = false;
			updateVisualState();
			props.onPressEnd?.();
		},
		0: create("UICorner")({ CornerRadius: innerRadius }),
		1: create("UIGradient")({
			Color: faceGradient,
			Rotation: 90,
		}),
		2: content,
		...(shine !== undefined ? { 3: shine } : {}),
	}) as TextButton;

	const bodyFrame = create("Frame")({
		Name: "Body",
		Size: UDim2.fromScale(1, 1),
		Position: UDim2.fromScale(0.5, 1),
		AnchorPoint: new Vector2(0.5, 1),
		BackgroundColor3: () => lastColor(faceGradient()).Lerp(BLACK, STYLE.LipDarken),
		BackgroundTransparency: props.faceTransparency ?? 0,
		BorderSizePixel: 0,
		ClipsDescendants: true,
		ZIndex: zIndex,
		0: create("UICorner")({ CornerRadius: radius }),
		1: create("UIStroke")({
			Color: outlineColor,
			Thickness: props.outlineThickness ?? STYLE.OutlineThickness,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		2: faceButton,
		3: create("UIScale")({
			Scale: 1,
		}),
	}) as Frame;
	bodyScale = bodyFrame.FindFirstChildOfClass("UIScale") as UIScale;

	return create("Frame")({
		Name: props.name ?? "FeatureButton",
		Size: props.size,
		Position: centeredAnchorPosition(props.size, props.position, props.anchorPoint),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		LayoutOrder: props.layoutOrder,
		ZIndex: zIndex,
		Visible: props.visible,
		0: bodyFrame,
	});
}
