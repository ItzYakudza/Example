import { TweenService } from "@rbxts/services";
import { cleanup, effect, source } from "@rbxts/vide";

/** Reactive numeric animation driven by TweenService. Retargeting cancels from the current value. */
export function tween(target: () => number, speed = 0.16, _damping = 0.7): [() => number] {
 const initial = target();
 const value = source(initial);
 const driver = new Instance("NumberValue");
 driver.Value = initial;
 const duration = math.clamp(0.02 / math.max(speed, 0.001), 0.1, 0.32);
 const info = new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
 let activeTween: Tween | undefined;
 const changed = driver.GetPropertyChangedSignal("Value").Connect(() => value(driver.Value));
 effect(() => {
  const targetValue = target();
  activeTween?.Cancel();
  activeTween = TweenService.Create(driver, info, { Value: targetValue });
  activeTween.Play();
 });
 cleanup(() => { activeTween?.Cancel(); changed.Disconnect(); driver.Destroy(); });
 return [value];
}
