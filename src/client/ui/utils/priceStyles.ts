import { create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

/** Applies the shared Gems HUD text gradient to a Price consumer without changing Price itself. */
export function applyGemPriceGradient(price: Frame): Frame {
	const value = price.FindFirstChild("Value");
	if (value?.IsA("TextLabel")) {
		create("UIGradient")({
			Color: Theme.gradients.gems,
			Rotation: 90,
		}).Parent = value;
	}
	return price;
}
