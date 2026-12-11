import { source, spring } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

/** Shared spring and pointer states for interactive simulator buttons. */
export function useButtonAnimation(
	hoverScale: number = Theme.motion.buttonHoverScale,
	pressScale: number = Theme.motion.buttonPressScale,
) {
	const target = source(1);
	const [scale] = spring(target, Theme.motion.buttonSpringSpeed, Theme.motion.buttonSpringDamping);

	return {
		scale,
		idle: () => target(1),
		hover: () => target(hoverScale),
		press: () => target(pressScale),
	};
}
