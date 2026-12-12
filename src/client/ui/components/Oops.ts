import { create } from "@rbxts/vide";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Theme } from "client/ui/theme/Theme";
import { UiStore } from "client/ui/stores/UiStore";

export interface OopsProps {
	message: () => string;
	visible: () => boolean;
	onClose: () => void;
}

/** Standalone purchase-error dialog, rendered as its own sibling frame. */
export function Oops(props: OopsProps) {
	return create("Frame")({
		Name: "EggPurchaseOops",
		Size: UDim2.fromOffset(420, 330),
		Position: UDim2.fromScale(0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		Visible: props.visible,
		ZIndex: 110,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 22) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 3 }),
		[2]: create("Frame")({
			Name: "Header",
			Size: new UDim2(1, 0, 0, 68),
			BackgroundColor3: Color3.fromRGB(55, 175, 235),
			BorderSizePixel: 0,
			ZIndex: 111,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
			[1]: create("Frame")({
				Name: "HeaderMask",
				Size: new UDim2(1, 0, 0, 18),
				Position: UDim2.fromScale(0, 1),
				AnchorPoint: new Vector2(0, 1),
				BackgroundColor3: Color3.fromRGB(55, 175, 235),
				BorderSizePixel: 0,
				ZIndex: 111,
			}),
			[2]: create("TextLabel")({
				Name: "Title",
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: "Oops!",
				TextColor3: Color3.fromRGB(255, 255, 255),
				TextSize: 34,
				FontFace: Theme.fonts.display,
				ZIndex: 112,
				[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
			}),
		}),
		[3]: create("TextLabel")({
			Name: "Message",
			Size: new UDim2(1, -32, 0, 44),
			Position: UDim2.fromOffset(16, 82),
			BackgroundTransparency: 1,
			Text: props.message,
			TextColor3: Color3.fromRGB(40, 43, 52),
			TextSize: 22,
			TextWrapped: true,
			FontFace: Theme.fonts.display,
			ZIndex: 112,
		}),
		[4]: create("TextLabel")({
			Name: "ConfusedFace",
			Size: UDim2.fromOffset(144, 112),
			Position: UDim2.fromOffset(138, 142),
			BackgroundTransparency: 1,
			Text: "😕",
			TextSize: 88,
			FontFace: Theme.fonts.display,
			ZIndex: 113,
		}),
		[5]: FeatureButton({
			name: "ErrorOk",
			text: "Ok!",
			size: UDim2.fromOffset(180, 58),
			position: UDim2.fromOffset(210, 286),
			anchorPoint: new Vector2(0.5, 0.5),
			gradient: Theme.gradients.green,
			disabled: UiStore.isTransitioning,
			textSize: 25,
			zIndex: 113,
			onClick: props.onClose,
		}),
	});
}
