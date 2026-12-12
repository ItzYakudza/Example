import { create } from "@rbxts/vide";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Window } from "client/ui/components/Window";
import { Theme } from "client/ui/theme/Theme";
import { UiStore } from "client/ui/stores/UiStore";

export interface OopsProps {
	message: () => string;
	visible: () => boolean;
	onClose: () => void;
	instantClose?: () => boolean;
}

/** Purchase-error dialog built on the same shared Window as every other modal. */
export function Oops(props: OopsProps) {
	const content = create("Frame")({
		Name: "OopsContent",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		[0]: create("TextLabel")({
			Name: "Message",
			Size: new UDim2(1, -24, 0, 48),
			Position: UDim2.fromOffset(12, 0),
			BackgroundTransparency: 1,
			Text: props.message,
			TextColor3: Color3.fromRGB(40, 43, 52),
			TextSize: 22,
			TextWrapped: true,
			FontFace: Theme.fonts.display,
		}),
		[1]: create("TextLabel")({
			Name: "ConfusedFace",
			Size: UDim2.fromOffset(120, 104),
			Position: UDim2.fromOffset(150, 48),
			BackgroundTransparency: 1,
			Text: "😕",
			TextSize: 82,
			FontFace: Theme.fonts.display,
		}),
		[2]: FeatureButton({
			name: "ErrorOk",
			text: "Ok!",
			size: UDim2.fromOffset(180, 58),
			position: new UDim2(0.5, 0, 1, -32),
			anchorPoint: new Vector2(0.5, 0.5),
			gradient: Theme.gradients.green,
			textSize: 25,
			zIndex: 3,
			onClick: () => {
				if (!UiStore.isTransitioning()) props.onClose();
			},
		}),
	});

	return Window({
		name: "EggPurchaseOops",
		title: "Oops!",
		size: UDim2.fromOffset(420, 330),
		visible: props.visible,
		instantClose: props.instantClose,
		onClose: props.onClose,
		headerColor: Color3.fromRGB(55, 175, 235),
		titleTextSize: 36,
		children: [content],
	});
}
