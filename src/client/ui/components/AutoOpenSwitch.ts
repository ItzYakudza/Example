import { tween } from "client/ui/utils/tween";
import { cleanup, create, effect, source } from "@rbxts/vide";
import { RunService } from "@rbxts/services";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";

export interface AutoOpenSwitchProps {
	enabled: () => boolean;
	onToggle: () => void;
	visible?: () => boolean;
}

/** Floating Auto Open toggle, visually matching the main AutoClicker switch. */
export function AutoOpenSwitch(props: AutoOpenSwitchProps) {
	const scaleTarget = source(1);
	const [iconScale] = tween(scaleTarget, 0.12, 0.72);
	const isEnabled = () => props.enabled() === true;
	let icon: ImageButton;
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
		[0]: (icon = create("ImageButton")({
			Name: "Icon",
			Size: UDim2.fromOffset(105, 105),
			Position: UDim2.fromOffset(60, 0),
			AnchorPoint: new Vector2(0.5, 0),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			Image: () => isEnabled() ? Assets.autoClickEnabled : Assets.autoClickDisabled,
			ImageColor3: Color3.fromRGB(255, 255, 255),
			ImageTransparency: 0,
			ScaleType: Enum.ScaleType.Fit,
			AutoButtonColor: false,
			ZIndex: 200,
			[0]: create("UIScale")({ Scale: iconScale }),
			MouseEnter: () => scaleTarget(isEnabled() ? 1.16 : 1.1),
			MouseLeave: () => scaleTarget(isEnabled() ? 1.1 : 1),
			InputBegan: (input: InputObject) => {
				if (input.UserInputType === Enum.UserInputType.MouseButton1 || input.UserInputType === Enum.UserInputType.Touch) {
					scaleTarget(0.92);
				}
			},
			InputEnded: (input: InputObject) => {
				if (input.UserInputType === Enum.UserInputType.MouseButton1 || input.UserInputType === Enum.UserInputType.Touch) {
					scaleTarget(isEnabled() ? 1.1 : 1);
				}
			},
			Activated: props.onToggle,
		})),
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
		scaleTarget(active ? 1.1 : 1);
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
