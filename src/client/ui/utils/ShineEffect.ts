import { TweenService } from "@rbxts/services";
import { create } from "@rbxts/vide";

export interface ShineEffectProps {
	visible?: boolean;
	image?: string;
	duration?: number;
	delay?: number;
}

/**
 * Reusable diagonal shine sweep for cards, badges and other UI surfaces.
 * The frame always matches its parent. Only the UIGradient moves, so the
 * effect's geometry can never extend beyond the surface it is applied to.
 */
export function ShineEffect(props: ShineEffectProps & { image: string }): ImageLabel;
export function ShineEffect(props?: ShineEffectProps): Frame;
export function ShineEffect(props: ShineEffectProps = {}): Frame | ImageLabel {
	const visible = props.visible ?? true;
	const gradient = create("UIGradient")({
		Rotation: 18,
		Offset: new Vector2(-1, 0),
		Transparency: new NumberSequence([
			new NumberSequenceKeypoint(0, 1),
			new NumberSequenceKeypoint(0.4, 1),
			new NumberSequenceKeypoint(0.46, 0.62),
			new NumberSequenceKeypoint(0.5, 0.08),
			new NumberSequenceKeypoint(0.54, 0.62),
			new NumberSequenceKeypoint(0.6, 1),
			new NumberSequenceKeypoint(1, 1),
		]),
	});
	const shine = props.image ? create("ImageLabel")({
		Name: "PortraitShine",
		Image: props.image,
		ImageColor3: new Color3(2, 2, 2),
		ScaleType: Enum.ScaleType.Fit,
		BackgroundTransparency: 1,
		Size: UDim2.fromScale(1, 1),
		Visible: false,
		ZIndex: 3,
		0: gradient,
	}) : create("Frame")({
		Name: "ShineEffect",
		Size: UDim2.fromScale(1, 1),
		Position: UDim2.fromScale(0, 0),
		AnchorPoint: Vector2.zero,
		Rotation: 0,
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BackgroundTransparency: 0.38,
		BorderSizePixel: 0,
		// Wait until the effect has its final parent before starting its sweep.
		Visible: false,
		ZIndex: 3,
		0: gradient,
	});
	const tween = TweenService.Create(gradient, new TweenInfo(
		props.duration ?? 1.65,
		Enum.EasingStyle.Sine,
		Enum.EasingDirection.InOut,
		-1,
		false,
		props.delay ?? 0.15,
	), { Offset: new Vector2(1, 0) });
	let started = false;
	const startWhenParented = () => {
		if (!visible || started || !shine.Parent) return;
		started = true;
		gradient.Offset = new Vector2(-1, 0);
		shine.Visible = true;
		tween.Play();
	};
	const ancestryConnection = shine.AncestryChanged.Connect(startWhenParented);
	startWhenParented();
	// Tooltip blocks are created imperatively, outside Vide scopes. Tie the tween lifetime to
	// the actual Instance instead of registering reactive cleanup from an unstable scope.
	shine.Destroying.Once(() => {
		ancestryConnection.Disconnect();
		tween.Cancel();
		tween.Destroy();
	});
	return shine;
}
