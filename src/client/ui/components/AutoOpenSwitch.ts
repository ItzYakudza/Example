import { cleanup, create, effect } from "@rbxts/vide";
import { RunService } from "@rbxts/services";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";

export interface AutoOpenSwitchProps {
	enabled: () => boolean;
	onToggle: () => void;
	visible?: () => boolean;
}

/** Floating Auto Open toggle, visually matching the main AutoClicker switch. */
export function AutoOpenSwitch(props: AutoOpenSwitchProps) {

	const isEnabled = () => props.enabled() === true;
	let icon: ImageLabel;
	let spinConnection: RBXScriptConnection | undefined;
	let wasEnabled = false;

	const container = create("Frame")({
		Name: "AutoOpenSwitch",
		Size: UDim2.fromOffset(120, 140),
		Position: UDim2.new(0, 20, 1, -18),
		AnchorPoint: new Vector2(0, 1),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Visible: () => props.visible?.() ?? true,
		ZIndex: 200,
		[0]: FeatureButton({
			name: "IconButton",
			size: UDim2.fromOffset(105, 105),
			position: UDim2.fromOffset(60, 52.5),
			anchorPoint: new Vector2(0.5, 0.5),
			zIndex: 200,
			faceTransparency: 1,
			lipHeight: 0,
			outlineThickness: 0,
			hoverScale: 1.1,
			pressScale: 0.92,
			content: (icon = create("ImageLabel")({
				Name: "Icon",
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Image: () => isEnabled() ? Assets.autoClickEnabled : Assets.autoClickDisabled,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 203,
			})),
			onClick: props.onToggle,
		}),
		[1]: create("TextLabel")({
			Name: "Label",
			Size: UDim2.fromOffset(120, 30),
			Position: UDim2.fromOffset(0, 105),
			BackgroundTransparency: 1,
			Text: "Auto Open",
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextSize: 21,
			FontFace: Theme.fonts.display,
			ZIndex: 201,
			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	});

	effect(() => {
		const active = isEnabled();
				spinConnection?.Disconnect();
		spinConnection = undefined;

		if (active) {
			spinConnection = RunService.RenderStepped.Connect((dt) => {
				icon.Rotation = (icon.Rotation + dt * 180) % 360;
			});
		} else if (wasEnabled) {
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

	cleanup(() => spinConnection?.Disconnect());
	return container;
}
