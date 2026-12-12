import { tween } from "client/ui/utils/tween";
import { cleanup, create, effect, source } from "@rbxts/vide";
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
 const scaleTarget = source(1);
 const [iconScale] = tween(scaleTarget, 0.12, 0.72);
 const isEnabled = () => enabled() === true;
 let icon: ImageButton;
 let spinConnection: RBXScriptConnection | undefined;
 let wasEnabled = false;

 const container = create("Frame")({
  Name: "AutoClickerSwitch",
  Size: UDim2.fromOffset(105, 105),
  Position: () => {
   const clickPosition = clickAreaPosition();
   return new UDim2(
    clickPosition.X.Scale,
    clickPosition.X.Offset + CLICK_AREA_WIDTH / 2 + 34 + 52.5,
    clickPosition.Y.Scale,
    clickPosition.Y.Offset - CLICK_AREA_WIDTH / 2 + 24,
   );
  },
  AnchorPoint: new Vector2(0.5, 0.5),
  BackgroundTransparency: 1,
  BorderSizePixel: 0,
  ZIndex: 12,
  [0]: (icon = create("ImageButton")({
   Name: "Icon",
   Size: UDim2.fromScale(1, 1),
   Position: UDim2.fromScale(0.5, 0.5),
   AnchorPoint: new Vector2(0.5, 0.5),
   BackgroundTransparency: 1,
   BorderSizePixel: 0,
   Image: () => isEnabled() ? Assets.autoClickEnabled : Assets.autoClickDisabled,
   ImageColor3: Color3.fromRGB(255, 255, 255),
   ImageTransparency: 0,
   ScaleType: Enum.ScaleType.Fit,
   AutoButtonColor: false,
   ZIndex: 12,
   [0]: create("UIScale")({ Scale: iconScale }),
   MouseEnter: () => scaleTarget(isEnabled() ? 1.16 : 1.1),
   MouseLeave: () => scaleTarget(isEnabled() ? 1.1 : 1),
   InputBegan: (input: InputObject) => {
    if (input.UserInputType === Enum.UserInputType.MouseButton1 || input.UserInputType === Enum.UserInputType.Touch) {
     scaleTarget(0.92);
    }
   },
   InputEnded: (input: InputObject) => {
    if (input.UserInputType === Enum.UserInputType.MouseButton1 || input.UserInputType === Enum.UserInputType.Touch) {
     scaleTarget(isEnabled() ? 1.1 : 1);
    }
   },
   Activated: () => {
    if (!hasUpgrade()) {
     if (UiStore.active() !== "upgrades") UiStore.toggle("upgrades");
     return;
    }
    UpgradeController.setAuto(!isEnabled());
   },
  })),

 });

 effect(() => {
  const active = isEnabled();
  scaleTarget(active ? 1.1 : 1);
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
