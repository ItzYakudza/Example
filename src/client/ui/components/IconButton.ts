import { create } from "@rbxts/vide";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Badge } from "client/ui/components/Badge";
import { Theme } from "client/ui/theme/Theme";

export interface IconButtonProps {
 name: string;
 image: string;
 glyph?: string;
 tint?: Color3;
 label: string;
 onClick: () => void;
 layoutOrder?: number;
 badge?: () => boolean;
 badgeCount?: () => number;
 visible?: boolean | (() => boolean);
}

/** Icon tile routed through the shared FeatureButton interaction and animation. */
export function IconButton(props: IconButtonProps) {
 const icon = props.image !== ""
  ? create("ImageLabel")({
     Name: "Icon",
     Size: UDim2.fromOffset(96, 96),
     Position: new UDim2(0.5, 0, 0, 0),
     AnchorPoint: new Vector2(0.5, 0),
     BackgroundTransparency: 1,
     Image: props.image,
     ScaleType: Enum.ScaleType.Fit,
     ZIndex: 5,
    })
  : create("Frame")({
     Name: "GlyphTile",
     Size: UDim2.fromOffset(96, 96),
     Position: new UDim2(0.5, 0, 0, 0),
     AnchorPoint: new Vector2(0.5, 0),
     BackgroundColor3: props.tint ?? Color3.fromRGB(40, 120, 255),
     BorderSizePixel: 0,
     ZIndex: 5,
     [0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerIcon) }),
     [1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.iconStroke }),
     [2]: create("UIGradient")({
      Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(170, 170, 185)),
      Rotation: 90,
     }),
     [3]: create("TextLabel")({
      Size: UDim2.fromScale(1, 1),
      BackgroundTransparency: 1,
      Text: props.glyph ?? "?",
      TextSize: 30,
      FontFace: Theme.fonts.display,
      TextColor3: Color3.fromRGB(255, 255, 255),
      ZIndex: 6,
      [0]: create("UIStroke")({
       Color: Theme.colors.textOutline,
       Thickness: Theme.sizes.textStrokeStrong,
       LineJoinMode: Enum.LineJoinMode.Bevel,
      }),
     }),
    });
 const content = create("Frame")({
  Name: "IconContent",
  Size: UDim2.fromScale(1, 1),
  BackgroundTransparency: 1,
  [0]: icon,
  [1]: create("TextLabel")({
   Name: "Label",
   Size: new UDim2(1, 0, 0, 36),
   Position: UDim2.fromOffset(0, 100),
   BackgroundTransparency: 1,
   Text: props.label,
   TextSize: props.label.size() > 9 ? 20 : 28,
   FontFace: Theme.fonts.display,
   TextColor3: Color3.fromRGB(255, 255, 255),
   ZIndex: 5,
   [0]: create("UIStroke")({
    Color: Theme.colors.textOutline,
    Thickness: Theme.sizes.textStroke,
    LineJoinMode: Enum.LineJoinMode.Bevel,
   }),
  }),
 });
 const children: Record<number, Instance> = {
  [0]: FeatureButton({
   name: props.name,
   size: UDim2.fromOffset(120, 132),
   position: UDim2.fromScale(0.5, 0.5),
   anchorPoint: new Vector2(0.5, 0.5),
   faceTransparency: 1,
   lipHeight: 0,
   outlineThickness: 0,
   hoverScale: Theme.motion.iconHoverScale,
   pressScale: Theme.motion.iconPressScale,
   content,
   onClick: props.onClick,
  }),
 };
 if (props.badge !== undefined || props.badgeCount !== undefined) {
  children[1] = Badge({
   name: "BadgeContainer",
   position: UDim2.fromOffset(128, 17),
   anchorPoint: new Vector2(1, 0.5),
   value: () => {
    if (props.badge?.()) return true;
    return props.badgeCount?.() ?? false;
   },
   textSize: 24,
   zIndex: 8,
  });
 }
 return create("Frame")({
  Name: props.name + "Container",
  Size: UDim2.fromOffset(120, 132),
  BackgroundTransparency: 1,
  LayoutOrder: props.layoutOrder,
  Visible: props.visible ?? true,
  ...children,
 });
}
