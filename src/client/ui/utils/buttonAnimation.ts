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
 const info = new TweenInfo(0.12, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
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
