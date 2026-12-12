import { source } from "@rbxts/vide";
import { tween } from "client/ui/utils/tween";
import { Theme } from "client/ui/theme/Theme";

/** Shared hover/press animation backed by a local numeric state. */
export function useButtonAnimation(
	hoverScale: number = Theme.motion.buttonHoverScale,
	pressScale: number = Theme.motion.buttonPressScale,
) {
	const target = source(1);
	const [scale] = tween(target, Theme.motion.buttonAnimationDuration);
	return {
		scale,
		idle: () => target(1),
		hover: () => target(hoverScale),
		press: () => target(pressScale),
	};
}

/** Converts an existing anchored position to a centered pivot without moving the control. */
export function centeredAnchorPosition(size: UDim2, position: UDim2 | undefined, anchorPoint?: Vector2): UDim2 | undefined {
 if (position === undefined) return undefined;
 const previous = anchorPoint ?? new Vector2(0, 0);
 const x = 0.5 - previous.X;
 const y = 0.5 - previous.Y;
 return new UDim2(
  position.X.Scale + size.X.Scale * x,
  position.X.Offset + size.X.Offset * x,
  position.Y.Scale + size.Y.Scale * y,
  position.Y.Offset + size.Y.Offset * y,
 );
}
