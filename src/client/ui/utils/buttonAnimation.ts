import { cleanup, source } from "@rbxts/vide";
import { UserInputService } from "@rbxts/services";
import { tween } from "client/ui/utils/tween";
import { Theme } from "client/ui/theme/Theme";

/** Shared hover/press animation with consistent mouse and touch release handling. */
export function useButtonAnimation(
	hoverScale: number = Theme.motion.buttonHoverScale,
	pressScale: number = Theme.motion.buttonPressScale,
) {
	const target = source(1);
	const [scale] = tween(target, Theme.motion.buttonAnimationDuration);
	const pressTarget = source(0);
	const [pressProgress] = tween(pressTarget, Theme.motion.buttonAnimationDuration);
	let hovered = false;
	let pressed = false;
	let mousePressed = false;

	const update = () => {
		if (pressed && (!mousePressed || hovered)) {
			target(pressScale);
			pressTarget(1);
		} else {
			target(hovered ? hoverScale : 1);
			pressTarget(0);
		}
	};

	const inputEnded = UserInputService.InputEnded.Connect((input) => {
		if (!pressed) return;
		if (input.UserInputType !== Enum.UserInputType.MouseButton1 && input.UserInputType !== Enum.UserInputType.Touch) return;
		pressed = false;
		mousePressed = false;
		update();
	});
	cleanup(() => inputEnded.Disconnect());

	return {
		scale,
		pressProgress,
		idle: () => { hovered = false; pressed = false; mousePressed = false; target(1); pressTarget(0); },
		hover: () => { hovered = true; update(); },
		press: () => { target(pressScale); pressTarget(1); },
		mouseEnter: () => { hovered = true; update(); },
		mouseLeave: () => { hovered = false; update(); },
		inputBegan: (input: InputObject) => {
			if (input.UserInputType !== Enum.UserInputType.MouseButton1 && input.UserInputType !== Enum.UserInputType.Touch) return;
			pressed = true;
			mousePressed = input.UserInputType === Enum.UserInputType.MouseButton1;
			update();
		},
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
