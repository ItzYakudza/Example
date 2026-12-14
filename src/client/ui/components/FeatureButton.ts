import { TweenService } from "@rbxts/services";
import { cleanup, create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";
import { centeredAnchorPosition } from "client/ui/utils/buttonAnimation";
import { onPointerRelease } from "client/ui/utils/pointer";

const STYLE = {
	LipHeight: 6,
	LipDarken: 0.52,
	OutlineThickness: 3.5,
	AnimationDuration: 0.08,
	HoverScale: 1.05,
	PressScale: 0.96,
	DisabledGradient: new ColorSequence(Color3.fromRGB(145, 148, 165), Color3.fromRGB(115, 118, 135)),
	ShineTransparency: 0.75,
	ShineWidth: 0.26,
	ShineTilt: 20,
	ShineSeconds: 0.7,
	ShineEveryS: 2.4,
	IconPadding: 10,
	DefaultIconSize: 30,
	DefaultTextSize: 30,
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
	/** Scale internal dimensions with the button's rendered size. */
	responsive?: boolean;
	cornerRadius?: number;
	layoutOrder?: number;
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
	const responsive = props.responsive ?? false;
	const referenceSize = props.size.Y.Offset > 0 ? props.size.Y.Offset : 76;
	const cornerPx = props.cornerRadius ?? math.min(12, Theme.sizes.cornerButton);
	const cornerScale = cornerPx / referenceSize;
	const radius = responsive ? new UDim(cornerScale, 0) : new UDim(0, cornerPx);
	const innerRadius = responsive ? new UDim(math.max(4, cornerPx - 1) / referenceSize, 0) : new UDim(0, math.max(4, cornerPx - 1));
	const lip = props.lipHeight ?? STYLE.LipHeight;
	const lipScale = lip / referenceSize;
	const iconSize = props.iconSize ?? STYLE.DefaultIconSize;
	const hasIcon = props.icon !== undefined;
	const textInset = hasIcon ? iconSize + STYLE.IconPadding * 2 : 0;

	let isHovered = false;
	let isPointerDown = false;
	let activeInput: InputObject | undefined;
	let bodyFrame!: Frame;
	let faceButton!: TextButton;
	let uiScale: UIScale;
	let activeTweens: Tween[] = [];
	let tweenConnections: RBXScriptConnection[] = [];

	const animateState = () => {
		const pressedInside = isHovered && isPointerDown && !isDisabled();
		const scale = pressedInside
			? (props.pressScale ?? STYLE.PressScale)
			: isHovered && !isPointerDown && !isDisabled()
				? (props.hoverScale ?? STYLE.HoverScale)
				: 1;
		const offset = pressedInside ? lip : 0;
		const info = new TweenInfo(
			STYLE.AnimationDuration,
			Enum.EasingStyle.Quad,
			Enum.EasingDirection.Out,
		);

		for (const connection of tweenConnections) connection.Disconnect();
		tweenConnections = [];
		for (const activeTween of activeTweens) {
			activeTween.Cancel();
			activeTween.Destroy();
		}
		activeTweens = [
			TweenService.Create(uiScale, info, { Scale: scale }),
			TweenService.Create(bodyFrame, info, { Size: new UDim2(1, 0, 1, -offset) }),
			TweenService.Create(faceButton, info, { Size: new UDim2(1, 0, 1, -(lip - offset)) }),
		];
		for (const activeTween of activeTweens) {
			const connection = activeTween.Completed.Connect(() => {
				connection.Disconnect();
			});
			tweenConnections.push(connection);
			activeTween.Play();
		}
	};

	const stopListening = onPointerRelease((input) => {
		if (!isPointerDown || activeInput !== input) return;
		isPointerDown = false;
		activeInput = undefined;
		if (input.UserInputType === Enum.UserInputType.Touch) isHovered = false;
		animateState();
		props.onPressEnd?.(input);
	});
	cleanup(() => {
		stopListening();
		for (const connection of tweenConnections) connection.Disconnect();
		tweenConnections = [];
		for (const activeTween of activeTweens) {
			activeTween.Cancel();
			activeTween.Destroy();
		}
		activeTweens = [];
	});

	const content = props.content ?? create("Frame")({
		Name: "Content",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		ZIndex: 2,
		...(hasIcon
			? {
				0: create("ImageLabel")({
					Name: "Icon",
					Size: responsive ? UDim2.fromScale(iconSize / referenceSize, iconSize / referenceSize) : UDim2.fromOffset(iconSize, iconSize),
					Position: responsive ? new UDim2(STYLE.IconPadding / referenceSize, 0, 0.5, 0) : new UDim2(0, STYLE.IconPadding, 0.5, 0),
					AnchorPoint: new Vector2(0, 0.5),
					BackgroundTransparency: 1,
					Image: props.icon ?? "",
					ScaleType: Enum.ScaleType.Fit,
					ZIndex: 2,
				}),
			}
			: {}),
		1: create("TextLabel")({
			Name: "Text",
			Size: responsive ? UDim2.fromScale(1 - textInset / referenceSize, 1) : new UDim2(1, -textInset, 1, 0),
			Position: responsive ? UDim2.fromScale(textInset / referenceSize, 0) : UDim2.fromOffset(textInset, 0),
			BackgroundTransparency: 1,
			Text: props.text ?? "",
			TextSize: props.textSize ?? STYLE.DefaultTextSize,
			TextScaled: props.textScaled ?? false,
			TextWrapped: props.textScaled ?? false,
			TextXAlignment: Enum.TextXAlignment.Center,
			TextYAlignment: Enum.TextYAlignment.Center,
			FontFace: Theme.fonts.display,
			TextColor3: WHITE,
			ZIndex: 2,
			0: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: responsive ? Theme.sizes.textStrokeStrong * (faceButton.AbsoluteSize.X / referenceSize) : Theme.sizes.textStrokeStrong,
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
			ZIndex: 2,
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
			ZIndex: 2,
			0: bar,
		}) as Frame;
	}

	faceButton = create("TextButton")({
		Name: "FaceButton",
		Size: responsive ? UDim2.fromScale(1, 1 - lipScale) : new UDim2(1, 0, 1, -lip),
		Position: UDim2.fromScale(0.5, 0),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundColor3: WHITE,
		BackgroundTransparency: props.faceTransparency ?? 0,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Active: true,
		Selectable: true,
		ZIndex: 1,

		Activated: () => {
			if (!isDisabled()) props.onClick();
		},
		InputBegan: (input: InputObject) => {
			if (isDisabled()) return;
			if (input.UserInputType !== Enum.UserInputType.MouseButton1 && input.UserInputType !== Enum.UserInputType.Touch) return;
			isPointerDown = true;
			activeInput = input;
			if (input.UserInputType === Enum.UserInputType.Touch) isHovered = true;
			animateState();
			props.onPressStart?.(input);
		},
		0: create("UICorner")({ CornerRadius: innerRadius }),
		1: create("UIGradient")({
			Color: faceGradient,
			Rotation: 90,
		}),
		2: content,
		...(shine !== undefined ? { 3: shine } : {}),
	}) as TextButton;

	bodyFrame = create("Frame")({
		Name: "Body",
		Size: UDim2.fromScale(1, 1),
		Position: UDim2.fromScale(0.5, 1),
		AnchorPoint: new Vector2(0.5, 1),
		BackgroundColor3: () => lastColor(faceGradient()).Lerp(BLACK, STYLE.LipDarken),
		BackgroundTransparency: props.faceTransparency ?? 0,
		BorderSizePixel: 0,
		ClipsDescendants: true,
		ZIndex: 0,
		0: create("UICorner")({ CornerRadius: radius }),
		1: create("UIStroke")({
			Color: outlineColor,
			Thickness: responsive ? (props.outlineThickness ?? STYLE.OutlineThickness) * (bodyFrame.AbsoluteSize.X / referenceSize) : props.outlineThickness ?? STYLE.OutlineThickness,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		2: faceButton,
	}) as Frame;

	uiScale = create("UIScale")({ Scale: 1 }) as UIScale;
	const root = create("Frame")({
		Name: props.name ?? "FeatureButton",
		Size: props.size,
		Position: centeredAnchorPosition(props.size, props.position, props.anchorPoint),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		LayoutOrder: props.layoutOrder,
		Visible: props.visible,
		MouseEnter: () => {
			isHovered = true;
			animateState();
			props.onHoverChange?.(true);
		},
		MouseLeave: () => {
			isHovered = false;
			animateState();
			props.onHoverChange?.(false);
		},
		0: bodyFrame,
		1: uiScale,
	}) as Frame;
	return root;
}
