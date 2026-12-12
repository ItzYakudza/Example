import { cleanup, create, effect, source, spring, values } from "@rbxts/vide";
import { RunService } from "@rbxts/services";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Price } from "client/ui/components/Price";
import { Assets } from "client/ui/theme/Assets";
import { formatCompact } from "shared/utils/FormatNumber";
import { setWindowOpen } from "client/controllers/WindowEffectsController";
import { Theme } from "client/ui/theme/Theme";
import { PetViewport } from "client/controllers/pets/PetVisuals";
import {
	EggDefinition, PetDefinition, getPetChance,
} from "shared/config/Pets";
import { HatchOption as HatchOptionData } from "shared/config/EggOpening";

const UserInputService = game.GetService("UserInputService");

export interface EggBillboardProps {
	egg: () => EggDefinition | undefined;
	adornee: () => BasePart | undefined;
	visible: () => boolean;
	panelOpen: () => boolean;
	/** Affordable, unique hatch choices with their original server choice and price. */
	options: () => HatchOptionData[];
	errorMessage: () => string;
	autoHatch: () => boolean;
	/** `choice` is the 1-based button number; the server decides the egg count. */
	onHatch: (choice: number) => void;
	onToggleAuto: () => void;
	onOpenPanel: () => void;
	onClosePanel: () => void;
}

function PetChanceItem(egg: EggDefinition, pet: PetDefinition) {
	return create("Frame")({
		Name: pet.Id,
		Size: UDim2.fromOffset(72, 100),
		BackgroundTransparency: 1,
		LayoutOrder: egg.Pets.indexOf(pet),
		[0]: PetViewport({
			name: pet.Id + "Preview",
			size: UDim2.fromOffset(70, 72),
			position: UDim2.fromOffset(1, 0),
			backgroundColor: Color3.fromRGB(255, 255, 255),
			cornerRadius: 8,
		}, pet.Id),
		[1]: create("TextLabel")({
			Name: "Chance",
			Size: UDim2.fromOffset(72, 24),
			Position: UDim2.fromOffset(0, 74),
			BackgroundTransparency: 1,
			Text: string.format("%.1f", getPetChance(egg, pet.Id)) + "%",
			TextColor3: Color3.fromRGB(25, 25, 25),
			TextSize: 15,
			FontFace: Theme.fonts.bold,
		}),
	});
}

function HatchOption(props: EggBillboardProps, choice: number) {
	const option = () => props.options().find((entry) => entry.Choice === choice);
	const visibleCount = () => props.options().size();
	const optionWidth = () => {
		const count = visibleCount();
		return count > 0 ? (516 - (count - 1) * 12) / count : 0;
	};
	const optionPosition = () => {
		const options = props.options();
		const index = options.findIndex((entry) => entry.Choice === choice);
		return index >= 0 ? index * (optionWidth() + 12) : 0;
	};
	const isVisible = () => option() !== undefined;

	return create("Frame")({
		Name: "HatchOption" + choice,
		Size: () => UDim2.fromOffset(optionWidth(), 104),
		Position: () => UDim2.fromOffset(optionPosition(), 0),
		BackgroundTransparency: 1,
		LayoutOrder: choice,
		Visible: isVisible,
		[0]: Price({
			name: "HatchPrice" + choice,
			icon: Assets.baseCurrency,
			value: () => formatCompact(option()?.Price ?? 0),
			height: 28,
			iconSize: 22,
			textSize: 21,
			fontFace: Theme.fonts.display,
			color: Color3.fromRGB(255, 255, 255),
			strokeColor: Theme.colors.textOutline,
			strokeThickness: 3,
			position: UDim2.fromScale(0.5, 0.13),
			visible: isVisible,
			zIndex: 6,
		}),
		[1]: FeatureButton({
			name: "HatchChoice" + choice,
			text: () => "Buy " + (option()?.Count ?? 1),
			size: new UDim2(1, 0, 0, 68),
			position: UDim2.fromOffset(0, 68),
			anchorPoint: new Vector2(0, 0.5),
			gradient: Theme.gradients.green,
			textSize: 23,
			zIndex: 113,
			visible: isVisible,
			onClick: () => props.onHatch(choice),
		}),
	});
}

/** One world BillboardGui with a centered, evenly spaced pet grid and a large interaction prompt. */
function EggWorldBillboard(props: EggBillboardProps) {
	const interactionAnimation = useButtonAnimation(1.08, 0.9);
	const cards = values(
		() => props.egg()?.Pets ?? [],
		(pet) => {
			const egg = props.egg();
			return egg ? PetChanceItem(egg, pet) : create("Frame")({});
		},
	);

	return create("BillboardGui")({
		Name: "PetEggBillboard",
		Size: UDim2.fromOffset(410, 218),
		StudsOffsetWorldSpace: Theme.eggBillboard.worldOffset,
		AlwaysOnTop: true,
		Active: true,
		LightInfluence: 0,
		MaxDistance: 1000,
		Adornee: props.adornee,
		Enabled: props.visible,
		[0]: create("Frame")({
			Name: "EggBillboardContent",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			[0]: create("Frame")({
				Name: "PetGridBackground",
				Size: UDim2.fromOffset(406, 116),
				Position: UDim2.fromOffset(2, 0),
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BorderSizePixel: 0,
				[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
				[1]: create("UIStroke")({ Color: Color3.fromRGB(30, 30, 30), Thickness: 1.5 }),
				[2]: create("UIPadding")({
					PaddingTop: new UDim(0, 7),
					PaddingBottom: new UDim(0, 7),
					PaddingLeft: new UDim(0, 7),
					PaddingRight: new UDim(0, 7),
				}),
				[3]: create("UIGridLayout")({
					CellSize: UDim2.fromOffset(72, 100),
					CellPadding: UDim2.fromOffset(6, 0),
					FillDirection: Enum.FillDirection.Horizontal,
					FillDirectionMaxCells: 5,
					HorizontalAlignment: Enum.HorizontalAlignment.Center,
					VerticalAlignment: Enum.VerticalAlignment.Center,
					SortOrder: Enum.SortOrder.LayoutOrder,
				}),
				[4]: cards,
			}),
			[1]: create("TextButton")({
				Name: "OpenEgg",
				Size: UDim2.fromOffset(76, 76),
				Position: UDim2.fromOffset(205, 168),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BorderSizePixel: 0,
				AutoButtonColor: false,
				Text: "",
				Active: true,
				Selectable: true,
				Activated: props.onOpenPanel,
				MouseEnter: interactionAnimation.hover,
				MouseLeave: interactionAnimation.idle,
				MouseButton1Down: interactionAnimation.press,
				MouseButton1Up: interactionAnimation.hover,
				[0]: create("UIScale")({ Scale: interactionAnimation.scale }),
				[1]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[2]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 3, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
				[3]: create("TextLabel")({
					Name: "Prompt",
					Size: UDim2.fromScale(1, 1),
					BackgroundTransparency: 1,
					Text: () => UserInputService.TouchEnabled && !UserInputService.KeyboardEnabled ? "Open" : "E",
					TextColor3: Color3.fromRGB(255, 255, 255),
					TextSize: () => UserInputService.TouchEnabled && !UserInputService.KeyboardEnabled ? 22 : 38,
					FontFace: Theme.fonts.display,
					[0]: create("UIStroke")({
						Color: Theme.colors.textOutline,
						Thickness: 3,
						LineJoinMode: Enum.LineJoinMode.Bevel,
					}),
				}),
			}),
		}),
	});
}

/** Floating auto-open switch, styled like the main AutoClicker switch. */
function AutoOpenSwitch(props: EggBillboardProps) {
	const scaleTarget = source(1);
	const [iconScale] = spring(scaleTarget, 0.12, 0.72);
	const isEnabled = () => props.autoHatch() === true;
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
		Visible: () => props.adornee() !== undefined,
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
			Activated: props.onToggleAuto,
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

/** Compact PS99-inspired modal: three equal purchase choices. */
function HatchControls(props: EggBillboardProps) {
	const [springProgress] = spring(() => (props.panelOpen() ? 1 : 0), 0.11, 0.62);
	const progress = () => math.clamp(springProgress(), 0, 1);
	const modalScale = () => 0.9 + 0.1 * progress();
	const modalOffset = () => (1 - progress()) * 18;
	const token = {};
	effect(() => setWindowOpen(token, props.panelOpen()));
	cleanup(() => setWindowOpen(token, false));

	const buttons = create("Frame")({
		Name: "HatchOptions",
		Size: new UDim2(1, -24, 0, 104),
		Position: UDim2.fromOffset(12, 294),
		BackgroundTransparency: 1,
		ZIndex: 1,
		[0]: HatchOption(props, 1),
		[1]: HatchOption(props, 2),
		[2]: HatchOption(props, 3),
	});

	const closeAnimation = useButtonAnimation(1.06, 0.93);
	const closeButton = create("Frame")({
		Name: "CloseButton",
		Size: UDim2.fromOffset(48, 48),
		Position: new UDim2(1, 10, 0, -10),
		AnchorPoint: new Vector2(1, 0),
		BackgroundTransparency: 1,
		ZIndex: 10,
		[0]: create("UIScale")({ Scale: closeAnimation.scale }),
		[1]: create("Frame")({
			Name: "BottomFace",
			ZIndex: 10,
			Size: UDim2.fromScale(1, 1),
			Position: UDim2.fromOffset(0, 5),
			BackgroundColor3: Color3.fromRGB(145, 25, 50),
			BorderSizePixel: 0,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 9) }),
		}),
		[2]: create("TextButton")({
			Name: "Button",
			ZIndex: 11,
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(235, 55, 85),
			BorderSizePixel: 0,
			Text: "",
			AutoButtonColor: false,
			Active: true,
			Selectable: true,
			Activated: props.onClosePanel,
			MouseEnter: closeAnimation.hover,
			MouseLeave: closeAnimation.idle,
			MouseButton1Down: closeAnimation.press,
			MouseButton1Up: closeAnimation.hover,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 9) }),
			[1]: create("UIStroke")({
				Color: Theme.colors.outline,
				Thickness: 4,
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			}),
			[2]: create("TextLabel")({
				Name: "X",
				ZIndex: 12,
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: "X",
				TextSize: 30,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),
				[0]: create("UIStroke")({
					Color: Theme.colors.textOutline,
					Thickness: 2,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
		}),
	});



	const errorModal = create("Frame")({
		Name: "EggPurchaseError",
		Size: UDim2.fromOffset(420, 330),
		Position: UDim2.fromScale(0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		Visible: () => props.panelOpen() && props.errorMessage() !== "",
		ZIndex: 110,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 22) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 5 }),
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
				[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 3 }),
			}),
		}),
		[3]: create("TextLabel")({
			Name: "Message",
			Size: new UDim2(1, -32, 0, 44),
			Position: UDim2.fromOffset(16, 82),
			BackgroundTransparency: 1,
			Text: props.errorMessage,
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
			textSize: 25,
			zIndex: 113,
			onClick: props.onClosePanel,
		}),
	});

	const modal = create("Frame")({
		Name: "EggHatchModal",
		Size: UDim2.fromOffset(540, 410),
		Position: () => new UDim2(0.5, 0, 0.5, modalOffset()),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		Active: true,
		Visible: () => props.panelOpen() && props.errorMessage() === "" || progress() > 0.01 && props.errorMessage() === "",
		ZIndex: 110,
		[0]: create("UIScale")({ Scale: modalScale }),
		[1]: create("UICorner")({ CornerRadius: new UDim(0, 24) }),
		[2]: create("UIStroke")({
			Color: Theme.colors.outline,
			Thickness: 5,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		[3]: create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, -100, 0, 78),
			Position: UDim2.fromOffset(50, 14),
			BackgroundTransparency: 1,
			Text: () => "Would you like to buy a\n" + (props.egg()?.Name ?? "Egg") + "?",
			TextColor3: Color3.fromRGB(35, 38, 48),
			TextSize: 33,
			TextWrapped: true,
			FontFace: Theme.fonts.display,
			TextXAlignment: Enum.TextXAlignment.Center,
			TextYAlignment: Enum.TextYAlignment.Center,
		}),
		[4]: create("ImageLabel")({
			Name: "EggIcon",
			Size: UDim2.fromOffset(144, 144),
			Position: UDim2.fromOffset(270, 184),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: Assets.eggOpener,
			ScaleType: Enum.ScaleType.Fit,
		}),
		[5]: buttons,
		[6]: closeButton,
	});

	for (const descendant of modal.GetDescendants()) {
		if (descendant.IsA("GuiObject")) descendant.ZIndex += 110;
	}

	return create("ScreenGui")({
		Name: "EggHatchControls",
		ResetOnSpawn: false,
		IgnoreGuiInset: true,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		Enabled: true,
		[0]: create("Frame")({
			Name: "ModalOverlay",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(0, 0, 0),
			BackgroundTransparency: () => 1 - progress() * 0.52,
			BorderSizePixel: 0,
			Active: false,
			Visible: () => props.panelOpen() || progress() > 0.01,
			ZIndex: 100,
			[0]: modal,
			[1]: errorModal,
		}),
		[1]: AutoOpenSwitch(props),
	});
}
export function EggBillboard(props: EggBillboardProps) {
	return create("Folder")({
		Name: "EggInteractionUI",
		[0]: EggWorldBillboard(props),
		[1]: HatchControls(props),
	});
}
