import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

/** Applies the shared Gems HUD text gradient to a Price consumer without changing Price itself. */
export function applyGemPriceGradient(price: Frame, enabled?: () => boolean): Frame {
	const value = price.FindFirstChild("Value");
	if (value?.IsA("TextLabel")) {
		create("UIGradient")({
			Color: () =>
				enabled && !enabled()
					? new ColorSequence(Color3.fromRGB(255, 155, 155), Color3.fromRGB(255, 155, 155))
					: Theme.gradients.gems,
			Rotation: 90,
		}).Parent = value;
	}
	return price;
}
