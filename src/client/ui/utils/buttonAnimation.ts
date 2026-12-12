import { TweenService } from "@rbxts/services";
import { cleanup, source } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

/** Tween-backed hover/press state shared by interactive UI controls. */
export function useButtonAnimation(
 hoverScale: number = Theme.motion.buttonHoverScale,
 pressScale: number = Theme.motion.buttonPressScale,
) {
 const driver = new Instance("NumberValue");
 driver.Value = 1;
 const scale = source(1);
 const info = new TweenInfo(Theme.motion.buttonAnimationDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
 let activeTween: Tween | undefined;
 const changed = driver.GetPropertyChangedSignal("Value").Connect(() => scale(driver.Value));
 const play = (value: number) => {
  activeTween?.Cancel();
  activeTween = TweenService.Create(driver, info, { Value: value });
  activeTween.Play();
 };
 cleanup(() => {
  activeTween?.Cancel();
  changed.Disconnect();
  driver.Destroy();
 });
 return {
  scale,
  idle: () => play(1),
  hover: () => play(hoverScale),
  press: () => play(pressScale),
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
