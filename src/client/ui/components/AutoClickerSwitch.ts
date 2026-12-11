import { cleanup, create, effect } from "@rbxts/vide";
import { RunService } from "@rbxts/services";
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
 let icon: ImageButton;
 let spinConnection: RBXScriptConnection | undefined;
 let wasEnabled = false;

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
  }),
 });

 effect(() => {
  const active = isEnabled();
  spinConnection?.Disconnect();
  spinConnection = undefined;

  if (active) {
   spinConnection = RunService.RenderStepped.Connect((dt) => {
    icon.Rotation = (icon.Rotation + dt * 180) % 360;
   });
  } else if (wasEnabled) {
   // Возвращаемся чуть быстрее обычного вращения, сохраняя направление по часовой.
   spinConnection = RunService.RenderStepped.Connect((dt) => {
    const nextRotation = icon.Rotation + dt * 220;
    if (nextRotation >= 360) {
     icon.Rotation = 0;
     spinConnection?.Disconnect();
     spinConnection = undefined;
    } else {
     icon.Rotation = nextRotation;
    }
   });
  }

  wasEnabled = active;
 });

 cleanup(() => {
  spinConnection?.Disconnect();
 });
 return container;
}
