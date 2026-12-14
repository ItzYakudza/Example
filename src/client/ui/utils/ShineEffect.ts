import { TweenService } from "@rbxts/services";
import { create } from "@rbxts/vide";
import { Assets } from "client/ui/theme/Assets";

export interface ShineEffectProps {
	visible?: boolean;
	duration?: number;
	delay?: number;
}

/** Reusable diagonal shine sweep for cards, badges and other UI surfaces. */
export function ShineEffect(props: ShineEffectProps = {}): Frame {
	const visible = props.visible ?? true;
	const shine = create("Frame")({
		Name: "ShineEffect",
		Size: new UDim2(0.42, 0, 1.35, 0),
		Position: UDim2.fromScale(-0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		Rotation: 0,
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BackgroundTransparency: 0.72,
		BorderSizePixel: 0,
		Visible: visible,
		ZIndex: 2,
		0: create("UIGradient")({
			Rotation: 18,
			Transparency: new NumberSequence([
				new NumberSequenceKeypoint(0, 1),
				new NumberSequenceKeypoint(0.5, 0.18),
				new NumberSequenceKeypoint(1, 1),
			]),
		}),
		1: create("ImageLabel")({
			Name: "ShinyStar",
			Size: UDim2.fromScale(0.34, 0.34),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: Assets.shinyStar,
			ImageColor3: Color3.fromRGB(255, 255, 255),
			ImageTransparency: 0.18,
			ScaleType: Enum.ScaleType.Fit,
		}),
	});
	const tween = TweenService.Create(shine, new TweenInfo(
		props.duration ?? 1.65,
		Enum.EasingStyle.Sine,
		Enum.EasingDirection.InOut,
		-1,
		false,
		props.delay ?? 0.15,
	), { Position: UDim2.fromScale(1.5, 0.5) });
	if (visible) tween.Play();
	// Tooltip blocks are created imperatively, outside Vide scopes. Tie the tween lifetime to
	// the actual Instance instead of registering reactive cleanup from an unstable scope.
	shine.Destroying.Once(() => tween.Cancel());
	return shine;
}
