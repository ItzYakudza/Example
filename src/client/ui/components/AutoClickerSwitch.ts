import { create, spring, source } from "@rbxts/vide";
import { UpgradeController } from "client/controllers/UpgradeController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { autoClickRate } from "shared/config/Upgrades";

/** Единственный обычный автокликер: доступен после покупки апгрейда. */
export function AutoClickerSwitch() {
 const level = PlayerDataStore.get<number>(["Upgrades", "AutoClicker"]);
 const enabled = PlayerDataStore.get<boolean>(["AutoClick"]);
 const hasUpgrade = () => (level() ?? 0) > 0;
 const isEnabled = () => enabled() === true;
 const target = source(1);
 const [scale] = spring(target, 0.1, 0.6);

 return create("TextButton")({
  Name: "AutoClickerSwitch",
  Size: UDim2.fromOffset(176, 46),
  Position: new UDim2(0.5, 0, 1, -12),
  AnchorPoint: new Vector2(0.5, 1),
  BackgroundColor3: Color3.fromRGB(255, 255, 255),
  BorderSizePixel: 0,
  Text: "",
  AutoButtonColor: false,
  ZIndex: 10,
  Activated: () => {
   if (!hasUpgrade()) {
    if (UiStore.active() !== "upgrades") UiStore.toggle("upgrades");
    return;
   }
   UpgradeController.setAuto(!isEnabled());
  },
  MouseEnter: () => target(1.05),
  MouseLeave: () => target(1),
  MouseButton1Down: () => target(0.94),
  MouseButton1Up: () => target(1.05),
  [0]: create("UIScale")({ Scale: scale }),
  [1]: create("UICorner")({ CornerRadius: new UDim(0, 13) }),
  [2]: create("UIStroke")({
   Color: Theme.colors.outline,
   Thickness: 3,
   ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
  }),
  [3]: create("UIGradient")({
   Color: () => isEnabled() ? Theme.gradients.green : Theme.gradients.red,
   Rotation: 90,
  }),
  [4]: create("TextLabel")({
   Size: UDim2.fromScale(1, 1),
   BackgroundTransparency: 1,
   Text: () => hasUpgrade()
    ? `AUTO CLICK · ${isEnabled() ? "ON" : "OFF"} · ${autoClickRate(level() ?? 0)}/s`
    : "AUTO CLICK · LOCKED",
   TextSize: 18,
   FontFace: Theme.fonts.display,
   TextColor3: Color3.fromRGB(255, 255, 255),
   ZIndex: 2,
   [0]: create("UIStroke")({
    Color: Theme.colors.textOutline,
    Thickness: 3,
    LineJoinMode: Enum.LineJoinMode.Bevel,
   }),
  }),
 });
}
