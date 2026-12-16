import { TweenService } from "@rbxts/services";
import { cleanup, create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";
import { SoundController } from "client/controllers/SoundController";
import type { SoundName } from "shared/config/Sounds";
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
	sound?: SoundName | false;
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
	textColor?: Color3 | (() => Color3);
	textSize?: number;
	textStrokeThickness?: number | (() => number);
	textScaled?: boolean;
	cornerRadius?: number;
	layoutOrder?: number;
	/** Base ZIndex for the button; internal layers are offset from this value. */
	zIndex?: number;
	disabled?: () => boolean;
	visible?: () => boolean;
	shine?: boolean;
	content?: Instance | false;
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

	const textColor = (): Color3 => {
		const color = props.textColor;
		return typeIs(color, "function") ? color() : color ?? WHITE;
	};

	const outlineColor = (): Color3 => {
		const color = props.outlineColor;
		return typeIs(color, "function") ? color() : color ?? Theme.colors.outline;
	};
	const cornerPx = props.cornerRadius ?? math.min(12, Theme.sizes.cornerButton);
	const radius = new UDim(0, cornerPx);
	const innerRadius = new UDim(0, math.max(4, cornerPx - 1));
	const lip = props.lipHeight ?? STYLE.LipHeight;
	const zIndex = props.zIndex ?? 1;
	const backZIndex = math.max(0, zIndex - 1);
	const frontZIndex = zIndex + 1;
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
			let connection: RBXScriptConnection;
			connection = activeTween.Completed.Connect(() => {
				connection.Disconnect();
				activeTween.Destroy();
				tweenConnections = tweenConnections.filter(item => item !== connection);
				activeTweens = activeTweens.filter(item => item !== activeTween);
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

	const content = props.content === false ? undefined : props.content ?? create("Frame")({
		Name: "Content",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		ZIndex: frontZIndex,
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
					ZIndex: frontZIndex,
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
			TextColor3: textColor,
			ZIndex: frontZIndex,
			0: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: props.textStrokeThickness ?? Theme.sizes.textStrokeStrong,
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
			ZIndex: frontZIndex,
		}) as Frame;
		const sweep = TweenService.Create(
			bar,
			new TweenInfo(STYLE.ShineSeconds, Enum.EasingStyle.Quad, Enum.EasingDirection.InOut, -1, false, STYLE.ShineEveryS),
			{ Position: UDim2.fromScale(1.3, 0.5) },
		);
		sweep.Play();
		cleanup(() => {
			sweep.Cancel();
			sweep.Destroy();
		});
		shine = create("Frame")({
			Name: "Shine",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			ClipsDescendants: true,
			Visible: () => !isDisabled(),
			ZIndex: frontZIndex,
			0: bar,
		}) as Frame;
	}

	faceButton = create("TextButton")({
		Name: "FaceButton",
		Size: new UDim2(1, 0, 1, -lip),
		Position: UDim2.fromScale(0.5, 0),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundColor3: WHITE,
		BackgroundTransparency: props.faceTransparency ?? 0,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Active: true,
		Selectable: true,
		ZIndex: zIndex,

		InputBegan: (input: InputObject) => {
			if (isDisabled() || isPointerDown) return;
			if (input.UserInputType !== Enum.UserInputType.MouseButton1 && input.UserInputType !== Enum.UserInputType.Touch) return;
			isPointerDown = true;
			activeInput = input;
			if (input.UserInputType === Enum.UserInputType.Touch) isHovered = true;
			animateState();
			props.onPressStart?.(input);
		},
		Activated: () => {
			if (isDisabled()) return;
			if (props.sound !== false) SoundController.play(props.sound ?? "UI_CLICK");
			props.onClick();
		},
		0: create("UICorner")({ CornerRadius: innerRadius }),
		1: create("UIGradient")({
			Color: faceGradient,
			Rotation: 90,
		}),
		...(content !== undefined ? { 3: content } : {}),
		...(shine !== undefined ? { 4: shine } : {}),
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
		ZIndex: backZIndex,
		0: create("UICorner")({ CornerRadius: radius }),
		1: create("UIStroke")({
			Color: outlineColor,
			Thickness: props.outlineThickness ?? STYLE.OutlineThickness,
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
		ZIndex: zIndex,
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
