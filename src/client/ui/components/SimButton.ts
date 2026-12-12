import { create } from "@rbxts/vide";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Theme } from "client/ui/theme/Theme";
import { centeredAnchorPosition } from "client/ui/utils/buttonAnimation";

export interface SimButtonProps {
 name?: string;
 text: string | (() => string);
 size: UDim2;
 position?: UDim2;
 anchorPoint?: Vector2;
 color?: Color3 | (() => Color3);
 gradient?: ColorSequence | (() => ColorSequence);
 strokeColor?: Color3 | (() => Color3);
 textSize?: number;
 textScaled?: boolean;
 layoutOrder?: number;
 zIndex?: number;
 disabled?: () => boolean;
 visible?: () => boolean;
 onClick: () => void;
 content?: Instance;
}

/** Compatibility wrapper: all simulator buttons share the FeatureButton implementation. */
export function SimButton(props: SimButtonProps) {
 const color = () => typeIs(props.color, "function") ? props.color() : props.color ?? Color3.fromRGB(70, 200, 100);
 const gradient = () => typeIs(props.gradient, "function")
  ? props.gradient()
  : props.gradient ?? new ColorSequence(color(), color().Lerp(Color3.fromRGB(0, 0, 0), 0.12));
 const stroke = () => typeIs(props.strokeColor, "function") ? props.strokeColor() : props.strokeColor ?? Color3.fromRGB(15, 40, 20);
 return create("Frame")({
  Name: props.name ?? "SimButtonAnchor",
  Size: props.size,
  Position: centeredAnchorPosition(props.size, props.position, props.anchorPoint),
  AnchorPoint: new Vector2(0.5, 0.5),
  BackgroundTransparency: 1,
  LayoutOrder: props.layoutOrder,
  ZIndex: props.zIndex,
  Visible: props.visible,
  [0]: FeatureButton({
   name: "FeatureButton",
   text: props.text,
   size: UDim2.fromScale(1, 1),
   position: UDim2.fromScale(0.5, 0.5),
   anchorPoint: new Vector2(0.5, 0.5),
   gradient,
   outlineColor: stroke,
   outlineThickness: Theme.sizes.stroke,
   textSize: props.textSize ?? 30,
   textScaled: props.textScaled,
   disabled: props.disabled,
   visible: () => true,
   content: props.content,
   onClick: props.onClick,
  }),
 });
}
