import { cleanup, create, effect, source, spring } from "@rbxts/vide";
import { RunService, TweenService } from "@rbxts/services";
import { UpgradeController } from "client/controllers/UpgradeController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { clickAreaPosition, CLICK_AREA_WIDTH } from "client/ui/utils/ClickAreaPosition";

/** Иконка переключения обычного автокликера рядом с кнопкой клика. */
export function AutoClickerSwitch() {
 const level = PlayerDataStore.get<number>(["Upgrades", "AutoClicker"]);
 const enabled = PlayerDataStore.get<boolean>(["AutoClick"]);
 const hasUpgrade = () => (level() ?? 0) > 0;
 const isEnabled = () => enabled() === true;
 const badgeTarget = source(1);
 const [badgeScale] = spring(badgeTarget, 0.12, 0.65);
 let icon: ImageButton;
 let spinConnection: RBXScriptConnection | undefined;
 let stopTween: Tween | undefined;
 let stopTweenConnection: RBXScriptConnection | undefined;

 const container = create("Frame")({
  Name: "AutoClickerSwitch",
  Size: UDim2.fromOffset(94, 94),
  Position: () => {
   const clickPosition = clickAreaPosition();
   return new UDim2(
    clickPosition.X.Scale,
    clickPosition.X.Offset + CLICK_AREA_WIDTH / 2 + 20,
    clickPosition.Y.Scale,
    clickPosition.Y.Offset - CLICK_AREA_WIDTH / 2 + 24,
   );
  },
  AnchorPoint: new Vector2(0, 0.5),
  BackgroundTransparency: 1,
  BorderSizePixel: 0,
  ZIndex: 12,
  [0]: (icon = create("ImageButton")({
   Name: "RebirthIcon",
   Size: UDim2.fromScale(1, 1),
   Position: UDim2.fromScale(0, 0),
   BackgroundTransparency: 1,
   BorderSizePixel: 0,
   Image: Assets.rebirth,
   ImageColor3: Color3.fromRGB(255, 255, 255),
   ImageTransparency: 0,
   ScaleType: Enum.ScaleType.Fit,
   AutoButtonColor: false,
   ZIndex: 12,
   Activated: () => {
    if (!hasUpgrade()) {
     if (UiStore.active() !== "upgrades") UiStore.toggle("upgrades");
     return;
    }
    UpgradeController.setAuto(!isEnabled());
   },
  })),
  [1]: create("Frame")({
   Name: "StateBadge",
   Size: UDim2.fromOffset(32, 32),
   Position: new UDim2(1, 1, 0, -1),
   AnchorPoint: new Vector2(1, 0),
   BackgroundColor3: Color3.fromRGB(255, 255, 255),
   BorderSizePixel: 0,
   ZIndex: 14,
   [0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
   [1]: create("UIStroke")({ Color: Color3.fromRGB(8, 12, 24), Thickness: 3 }),
   [2]: create("UIGradient")({
    Color: () => isEnabled()
     ? new ColorSequence(Color3.fromRGB(145, 255, 125), Color3.fromRGB(25, 170, 55))
     : new ColorSequence(Color3.fromRGB(255, 135, 135), Color3.fromRGB(195, 30, 45)),
    Rotation: 90,
   }),
   [3]: create("UIScale")({ Scale: badgeScale }),
  }),
 });

 effect(() => {
  badgeTarget(isEnabled() ? 1.12 : 0.9);
  stopTweenConnection?.Disconnect();
  stopTweenConnection = undefined;
  stopTween?.Cancel();
  stopTween = undefined;
  spinConnection?.Disconnect();
  spinConnection = undefined;

  if (isEnabled()) {
   spinConnection = RunService.RenderStepped.Connect((dt) => {
    icon.Rotation = (icon.Rotation + dt * 180) % 360;
   });
  } else {
   // Всегда доводим вращение вперёд по часовой до полного оборота.
   const clockwiseTarget = 360;
   stopTween = TweenService.Create(
    icon,
    new TweenInfo(0.45, Enum.EasingStyle.Quart, Enum.EasingDirection.Out),
    { Rotation: clockwiseTarget },
   );
   stopTweenConnection = stopTween.Completed.Connect((playbackState) => {
    if (playbackState === Enum.PlaybackState.Completed) icon.Rotation = 0;
   });
   stopTween.Play();
  }
 });

 cleanup(() => {
  spinConnection?.Disconnect();
  stopTweenConnection?.Disconnect();
  stopTween?.Cancel();
 });
 return container;
}
