import { create } from "@rbxts/vide";
import { Assets, LagoonIcons } from "client/ui/theme/Assets";

export type LagoonIcon = keyof typeof LagoonIcons;

interface Props {
	id: LagoonIcon;
	size: UDim2;
	position?: UDim2;
	anchorPoint?: Vector2;
	zIndex?: number;
}

/** Relative cropping keeps the same bounds if Roblox downsamples the 1254px atlas. */
export function AtlasIcon(props: Props): Frame {
	const [x, y, width, height, fallback] = LagoonIcons[props.id];
	const atlas = Assets.lagoon !== "";
	return create("Frame")({
		Name: props.id,
		Size: props.size,
		Position: props.position,
		AnchorPoint: props.anchorPoint,
		BackgroundTransparency: 1,
		ZIndex: props.zIndex ?? 1,
		0: create("Frame")({
			Size: UDim2.fromScale(1, 1),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			ClipsDescendants: true,
			0: create("UIAspectRatioConstraint")({ AspectRatio: atlas ? width / height : 1 }),
			1: create("ImageLabel")({
				BackgroundTransparency: 1,
				Image: atlas ? Assets.lagoon : fallback,
				Size: atlas ? UDim2.fromScale(1254 / width, 1254 / height) : UDim2.fromScale(1, 1),
				Position: atlas ? UDim2.fromScale(-x / width, -y / height) : new UDim2(),
			}),
		}),
	});
}
