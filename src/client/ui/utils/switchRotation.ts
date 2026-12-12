import { TweenService } from "@rbxts/services";

/**
 * Smooth icon rotation for active switches.
 * Each turn is tweened to the next exact 360-degree boundary, avoiding frame-step jitter
 * and accumulated floating-point drift. Disabling eases the current turn to its boundary.
 */
export function createSwitchRotation(icon: GuiObject) {
 let tween: Tween | undefined;
 let completedConnection: RBXScriptConnection | undefined;
 let generation = 0;
 let active = false;
 let destroyed = false;

 const clearTween = () => {
  completedConnection?.Disconnect();
  completedConnection = undefined;
  if (tween) {
   tween.Cancel();
   tween.Destroy();
   tween = undefined;
  }
 };

 const playTo = (
  target: number,
  duration: number,
  style: Enum.EasingStyle,
  onComplete: () => void,
 ) => {
  const token = ++generation;
  const nextTween = TweenService.Create(
   icon,
   new TweenInfo(math.max(duration, 0.06), style, Enum.EasingDirection.Out),
   { Rotation: target },
  );
  tween = nextTween;
  completedConnection = nextTween.Completed.Connect((playbackState) => {
   if (token !== generation) return;
   completedConnection?.Disconnect();
   completedConnection = undefined;
   nextTween.Destroy();
   if (tween === nextTween) tween = undefined;
   if (playbackState === Enum.PlaybackState.Completed && !destroyed) onComplete();
  });
  nextTween.Play();
 };

 const spin = () => {
  if (!active || destroyed) return;
  const nextTurn = (math.floor(icon.Rotation / 360) + 1) * 360;
  const remaining = nextTurn - icon.Rotation;
  playTo(nextTurn, 1.5 * (remaining / 360), Enum.EasingStyle.Linear, () => {
   if (!active) return;
   icon.Rotation = 0;
   spin();
  });
 };

 return {
  setEnabled(enabled: boolean) {
   if (destroyed || active === enabled) return;
   active = enabled;
   generation++;
   clearTween();

   if (active) {
    spin();
    return;
   }

   const nextTurn = (math.floor(icon.Rotation / 360) + 1) * 360;
   const remaining = nextTurn - icon.Rotation;
   if (remaining < 0.5) {
    icon.Rotation = 0;
    return;
   }

   // A short ease-out makes stopping feel intentional instead of abruptly cutting the spin.
   playTo(nextTurn, 0.32 * (remaining / 360), Enum.EasingStyle.Quart, () => {
    icon.Rotation = 0;
   });
  },
  destroy() {
   if (destroyed) return;
   destroyed = true;
   active = false;
   generation++;
   clearTween();
  },
 };
}
