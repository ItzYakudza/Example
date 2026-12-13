import { cleanup, create, effect } from "@rbxts/vide";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { UpgradeController } from "client/controllers/UpgradeController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { clickAreaPosition, CLICK_AREA_WIDTH, CLICK_BUTTON_LOWER_HALF_CENTER_OFFSET } from "client/ui/utils/ClickAreaPosition";
import { createSwitchRotation } from "client/ui/utils/switchRotation";

/** Иконка переключения обычного автокликера рядом с кнопкой клика. */
export function AutoClickerSwitch() {
 const level = PlayerDataStore.get<number>(["Upgrades", "AutoClicker"]);
 const enabled = PlayerDataStore.get<boolean>(["AutoClick"]);
 const hasUpgrade = () => (level() ?? 0) > 0;
 const isEnabled = () => enabled() === true;
 let icon: ImageLabel;

 const rotation = createSwitchRotation((icon = create("ImageLabel")({
  Name: "Icon",
  Size: UDim2.fromScale(1, 1),
  BackgroundTransparency: 1,
  Image: () => isEnabled() ? Assets.autoClickEnabled : Assets.autoClickDisabled,
  ScaleType: Enum.ScaleType.Fit,
  ZIndex: 15,
 })));

 const container = create("Frame")({
  Name: "AutoClickerSwitch",
  Size: UDim2.fromOffset(105, 105),
  Position: () => {
   const clickPosition = clickAreaPosition();
   return new UDim2(
    clickPosition.X.Scale,
    clickPosition.X.Offset + CLICK_AREA_WIDTH / 2 + 34 + 52.5,
    clickPosition.Y.Scale,
    clickPosition.Y.Offset + CLICK_BUTTON_LOWER_HALF_CENTER_OFFSET,
   );
  },
  AnchorPoint: new Vector2(0.5, 0.5),
  BackgroundTransparency: 1,
  BorderSizePixel: 0,
  Visible: hasUpgrade,
  ZIndex: 12,
  [0]: FeatureButton({
   name: "IconButton",
   size: UDim2.fromOffset(105, 105),
   position: UDim2.fromScale(0.5, 0.5),
   anchorPoint: new Vector2(0.5, 0.5),
   zIndex: 12,
   faceTransparency: 1,
   lipHeight: 0,
   outlineThickness: 0,
   hoverScale: 1.1,
   pressScale: 0.92,
   content: icon,
   onClick: () => {
    if (!hasUpgrade()) {
     if (UiStore.active() !== "upgrades") UiStore.toggle("upgrades");
     return;
    }
    UpgradeController.setAuto(!isEnabled());
   },
  }),
 });

 effect(() => rotation.setEnabled(isEnabled()));
 cleanup(() => rotation.destroy());
 return container;
}
