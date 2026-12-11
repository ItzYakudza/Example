import { create } from "@rbxts/vide";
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

 return create("ImageButton")({
  Name: "AutoClickerSwitch",
  Size: UDim2.fromOffset(76, 76),
  Position: () => {
   const clickPosition = clickAreaPosition();
   return new UDim2(
    clickPosition.X.Scale,
    clickPosition.X.Offset + CLICK_AREA_WIDTH / 2 + 18,
    clickPosition.Y.Scale,
    clickPosition.Y.Offset - CLICK_AREA_WIDTH / 2,
   );
  },
  AnchorPoint: new Vector2(0, 0.5),
  BackgroundTransparency: 1,
  BorderSizePixel: 0,
  Image: Assets.autoClick,
  ImageColor3: () => hasUpgrade()
   ? isEnabled() ? Color3.fromRGB(255, 255, 255) : Color3.fromRGB(155, 155, 155)
   : Color3.fromRGB(100, 100, 100),
  ImageTransparency: () => hasUpgrade() ? 0 : 0.35,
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
 });
}
