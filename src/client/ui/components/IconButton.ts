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

/** Icon tile implemented through the shared FeatureButton surface. */
export function IconButton(props: IconButtonProps) {
 const content = create("Frame")({
  Name: "IconContent",
  Size: UDim2.fromScale(1, 1),
  BackgroundTransparency: 1,
  [0]: props.image !== ""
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
   : create("TextLabel")({
      Name: "Glyph",
      Size: UDim2.fromOffset(96, 96),
      Position: new UDim2(0.5, 0, 0, 0),
      AnchorPoint: new Vector2(0.5, 0),
      BackgroundColor3: props.tint ?? Color3.fromRGB(40, 120, 255),
      Text: props.glyph ?? "?",
      TextSize: 30,
      FontFace: Theme.fonts.display,
      TextColor3: Color3.fromRGB(255, 255, 255),
      ZIndex: 5,
      [0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerIcon) }),
      [1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.iconStroke }),
      [2]: create("UIGradient")({ Color: new ColorSequence(Color3.fromRGB(255,255,255), Color3.fromRGB(170,170,185)), Rotation: 90 }),
      [3]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: Theme.sizes.textStrokeStrong }),
     }),
  [1]: create("TextLabel")({
   Name: "Label",
   Size: new UDim2(1, 0, 0, 36),
   Position: UDim2.fromOffset(0, 100),
   BackgroundTransparency: 1,
   Text: props.label,
   TextSize: 28,
   FontFace: Theme.fonts.display,
   TextColor3: Color3.fromRGB(255, 255, 255),
   ZIndex: 5,
   [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: Theme.sizes.textStroke }),
  }),
 });
 const frame = FeatureButton({
  name: props.name,
  text: "",
  size: UDim2.fromOffset(120, 132),
  position: UDim2.fromScale(0.5, 0.5),
  anchorPoint: new Vector2(0.5, 0.5),
  gradient: new ColorSequence(props.tint ?? Color3.fromRGB(75, 110, 190), props.tint ?? Color3.fromRGB(45, 70, 130)),
  cornerRadius: Theme.sizes.cornerIcon,
  outlineColor: Theme.colors.outline,
  content,
  onClick: props.onClick,
 });
 const wrapper = create("Frame")({
  Name: props.name + "Container",
  Size: UDim2.fromOffset(120, 132),
  BackgroundTransparency: 1,
  LayoutOrder: props.layoutOrder,
  Visible: props.visible ?? true,
  [0]: frame,
 });
 const badge = props.badge;
 const badgeCount = props.badgeCount;
 if (badge !== undefined || badgeCount !== undefined) {
  Badge({
   name: "BadgeContainer",
   position: UDim2.fromOffset(128, 17),
   anchorPoint: new Vector2(1, 0.5),
   value: () => {
    if (badge?.()) return true;
    return badgeCount?.() ?? false;
   },
   textSize: 24,
   zIndex: 8,
  }).Parent = wrapper;
 }
 return wrapper;
}
