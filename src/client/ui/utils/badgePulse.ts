import { cleanup } from "@rbxts/vide";
import { TweenService } from "@rbxts/services";

/** Repeating soft bubble that expands out from behind an availability badge. */
export function attachBadgePulse(pulse: Frame) {
 let alive = true;
 const tween = TweenService.Create(
  pulse,
  new TweenInfo(0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
  {
   Size: UDim2.fromOffset(pulse.Size.X.Offset * 2.15, pulse.Size.Y.Offset * 2.15),
   BackgroundTransparency: 1,
  },
 );
 cleanup(() => {
  alive = false;
  tween.Cancel();
 });
 task.spawn(() => {
  while (alive) {
   if (pulse.Parent && pulse.Visible) {
    pulse.Size = UDim2.fromOffset(30, 30);
    pulse.BackgroundTransparency = 0.48;
    tween.Play();
    tween.Completed.Wait();
    tween.Cancel();
   } else {
    task.wait(0.15);
   }
   if (alive) task.wait(1.15);
  }
 });
}
