import { cleanup, create, effect } from "@rbxts/vide";
import { RunService, TweenService } from "@rbxts/services";
import { RebirthController } from "client/controllers/RebirthController";
import { PurchaseController } from "client/controllers/PurchaseController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";

/** Compact Auto Rebirth control beside the main click button. */
export function AutoRebirthToggle() {
 const enabled = PlayerDataStore.get<boolean>(["AutoRebirth", "Enabled"]);
 const passes = PlayerDataStore.get<Record<string, { Owned?: boolean }>>(["GamePasses"]);
 const owned = () => passes()?.["AutoRebirth"]?.Owned === true;
 const isEnabled = () => enabled() === true;
 let button: ImageButton;
 let spinConnection: RBXScriptConnection | undefined;
 let stopTween: Tween | undefined;

 button = create("ImageButton")({
  Name: "AutoRebirthToggle",
  Size: UDim2.fromOffset(62, 62),
  Position: new UDim2(1, 18, 0.5, 0),
  AnchorPoint: new Vector2(0, 0.5),
  BackgroundColor3: Color3.fromRGB(255, 255, 255),
  BorderSizePixel: 0,
  AutoButtonColor: false,
  Image: Assets.autoRebirth,
  ScaleType: Enum.ScaleType.Fit,
  ZIndex: 12,
  Activated: () => {
   if (!owned()) PurchaseController.promptGamePass("AutoRebirth");
   else RebirthController.setAutoRebirth(!isEnabled());
  },
  [0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
  [1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 3 }),
  [2]: create("UIGradient")({ Color: Theme.gradients.gloss, Rotation: 90 }),
  [3]: create("Frame")({
   Name: "StateBadge",
   Size: UDim2.fromOffset(38, 21),
   Position: new UDim2(1, 5, 1, 5),
   AnchorPoint: new Vector2(1, 1),
   BackgroundColor3: Color3.fromRGB(255, 255, 255),
   BorderSizePixel: 0,
   ZIndex: 14,
   [0]: create("UICorner")({ CornerRadius: new UDim(0, 7) }),
   [1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 2 }),
   [2]: create("UIGradient")({
    Color: () => isEnabled() ? Theme.gradients.green : Theme.gradients.red,
    Rotation: 90,
   }),
   [3]: create("TextLabel")({
    Size: UDim2.fromScale(1, 1),
    BackgroundTransparency: 1,
    Text: () => isEnabled() ? "ON" : "OFF",
    TextSize: 15,
    FontFace: Theme.fonts.display,
    TextColor3: Color3.fromRGB(255, 255, 255),
    ZIndex: 15,
    [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
   }),
  }),
 });

 effect(() => {
  stopTween?.Cancel();
  stopTween = undefined;
  spinConnection?.Disconnect();
  spinConnection = undefined;

  if (isEnabled()) {
   spinConnection = RunService.RenderStepped.Connect((dt) => {
    button.Rotation = (button.Rotation + dt * 180) % 360;
   });
  } else {
   stopTween = TweenService.Create(
    button,
    new TweenInfo(0.5, Enum.EasingStyle.Quart, Enum.EasingDirection.Out),
    { Rotation: 0 },
   );
   stopTween.Play();
  }
 });

 cleanup(() => {
  spinConnection?.Disconnect();
  stopTween?.Cancel();
 });
 return button;
}
