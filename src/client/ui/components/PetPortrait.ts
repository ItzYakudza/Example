import { cleanup, create } from "@rbxts/vide";
import { Assets, PetIcons } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { ShineEffect } from "client/ui/utils/ShineEffect";
import { Rainbow } from "client/ui/utils/Rainbow";
import type { PetVariant } from "shared/config/Pets";

interface Props {
	speciesId: string;
	variant?: PetVariant;
	shiny?: boolean;
	size: UDim2;
	position?: UDim2;
	anchorPoint?: Vector2;
	zIndex?: number;
}

export function PetPortrait(props: Props): ImageLabel {
	const image = PetIcons[props.speciesId] ?? Assets.pets;
	const portrait = create("ImageLabel")({
		Name: props.speciesId,
		Image: image,
		BackgroundTransparency: 1,
		Size: props.size,
		Position: props.position,
		AnchorPoint: props.anchorPoint,
		ScaleType: Enum.ScaleType.Fit,
		ZIndex: props.zIndex ?? 1,
	});
	if (props.variant === "Gold" || props.variant === "Rainbow") {
		const layer = create("ImageLabel")({
			Name: props.variant,
			Image: image,
			ImageTransparency: 0.08,
			ScaleType: Enum.ScaleType.Fit,
			BackgroundTransparency: 1,
			Size: UDim2.fromScale(1, 1),
			Parent: portrait,
		});
		cleanup(Rainbow.Apply(layer, 0.28, props.variant === "Gold" ? Theme.gradients.gold : Theme.gradients.rainbow));
	}
	if (props.shiny) ShineEffect({ image, duration: 1.25, delay: 0.6 }).Parent = portrait;
	return portrait;
}
