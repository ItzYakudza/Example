import { cleanup, create, effect } from "@rbxts/vide";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { createSwitchRotation } from "client/ui/utils/switchRotation";

export interface AutoOpenSwitchProps {
 enabled: () => boolean;
 onToggle: () => void;
 visible?: () => boolean;
}

/** Compact Auto Open toggle, visually matching the main AutoClicker switch. */
export function AutoOpenSwitch(props: AutoOpenSwitchProps) {
 const isEnabled = () => props.enabled() === true;
 let icon: ImageLabel;

 const rotation = createSwitchRotation((icon = create("ImageLabel")({
  Name: "Icon",
  Size: UDim2.fromScale(1, 1),
  BackgroundTransparency: 1,
  Image: () => isEnabled() ? Assets.autoClickEnabled : Assets.autoClickDisabled,
  ScaleType: Enum.ScaleType.Fit,
  ZIndex: 203,
 })));

 const container = create("Frame")({
  Name: "AutoOpenSwitch",
  Size: UDim2.fromOffset(64, 74),
  Position: new UDim2(0, 20, 1, -18),
  AnchorPoint: new Vector2(0, 1),
  BackgroundTransparency: 1,
  BorderSizePixel: 0,
  Visible: () => props.visible?.() ?? true,
  ZIndex: 200,
  [0]: FeatureButton({
   name: "IconButton",
   size: UDim2.fromOffset(50, 50),
   position: new UDim2(0.5, 0, 0, 25),
   anchorPoint: new Vector2(0.5, 0.5),
   zIndex: 200,
   faceTransparency: 1,
   lipHeight: 0,
   outlineThickness: 0,
   hoverScale: 1.08,
   pressScale: 0.94,
   content: icon,
   onClick: props.onToggle,
  }),
  [1]: create("TextLabel")({
   Name: "Label",
   Size: UDim2.fromOffset(64, 20),
   Position: UDim2.fromOffset(0, 53),
   BackgroundTransparency: 1,
   Text: "Auto Open",
   TextColor3: Color3.fromRGB(255, 255, 255),
   TextSize: 14,
   FontFace: Theme.fonts.display,
   ZIndex: 201,
   [0]: create("UIStroke")({
    Color: Theme.colors.textOutline,
    Thickness: 1.5,
    LineJoinMode: Enum.LineJoinMode.Bevel,
   }),
  }),
 });

 effect(() => rotation.setEnabled(isEnabled()));
 cleanup(() => rotation.destroy());
 return container;
}
