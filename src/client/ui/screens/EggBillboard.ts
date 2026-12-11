import { create, values } from "@rbxts/vide";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
import { SimButton } from "client/ui/components/SimButton";
import { Price } from "client/ui/components/Price";
import { Assets } from "client/ui/theme/Assets";
import { formatCompact } from "shared/utils/FormatNumber";
import { Window } from "client/ui/components/Window";
import { Theme } from "client/ui/theme/Theme";
import { PetViewport } from "client/controllers/pets/PetVisuals";
import {
	EggDefinition, PetDefinition, getPetChance,
} from "shared/config/Pets";
import { HATCH_BUTTON_COUNT, HatchOption as HatchOptionData } from "shared/config/EggOpening";

const UserInputService = game.GetService("UserInputService");

export interface EggBillboardProps {
	egg: () => EggDefinition | undefined;
	adornee: () => BasePart | undefined;
	visible: () => boolean;
	panelOpen: () => boolean;
	/** One entry per hatch button: how many eggs it opens, what that costs and whether the player can afford it. */
	options: () => HatchOptionData[];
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

function HatchButton(props: EggBillboardProps, choice: number) {
	const option = () => props.options()[choice - 1];
	const disabled = () => !option().Enabled;
	return SimButton({
		name: "HatchChoice" + choice,
		text: () => "OPEN x" + option().Count,
		size: UDim2.fromOffset(142, 64),
		position: UDim2.fromOffset(71, 72),
		anchorPoint: new Vector2(0.5, 0.5),
		color: Color3.fromRGB(70, 200, 100),
		gradient: Theme.gradients.gloss,
		strokeColor: Theme.colors.outline,
		textSize: 22,
		disabled,
		onClick: () => props.onHatch(choice),
	});
}

function HatchOption(props: EggBillboardProps, choice: number) {
	const totalPrice = () => formatCompact(props.options()[choice - 1].Price);
	return create("Frame")({
		Name: "HatchOption" + choice,
		Size: UDim2.fromOffset(142, 104),
		BackgroundTransparency: 1,
		[0]: Price({
			name: "HatchPrice",
			icon: Assets.baseCurrency,
			value: totalPrice,
			height: 28,
			iconSize: 22,
			textSize: 21,
			fontFace: Theme.fonts.display,
			color: Color3.fromRGB(255, 235, 135),
			strokeColor: Theme.colors.textOutline,
			strokeThickness: 3,
			position: UDim2.fromScale(0.5, 0.13),
			zIndex: 6,
		}),
		[1]: HatchButton(props, choice),
	});
}

function hatchOptionFrames(props: EggBillboardProps): Record<number, Instance> {
	const frames: Record<number, Instance> = {};
	for (let choice = 1; choice <= HATCH_BUTTON_COUNT; choice++) frames[choice] = HatchOption(props, choice);
	return frames;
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

/** The hatch options use the same animated Window component as the other game panels. */
function HatchControls(props: EggBillboardProps) {
	const buttons = create("Frame")({
		Name: "HatchOptions",
		Size: UDim2.fromOffset(760, 108),
		BackgroundTransparency: 1,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			Padding: new UDim(0, 10),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		...hatchOptionFrames(props),
		// Index follows the HATCH_BUTTON_COUNT (3) option frames above.
		[4]: create("Frame")({
			Name: "AutoHatchOption",
			Size: UDim2.fromOffset(142, 104),
			BackgroundTransparency: 1,
			[0]: create("TextLabel")({
				Name: "AutoLabel",
				Size: UDim2.fromOffset(142, 28),
				Position: UDim2.fromOffset(0, 0),
				BackgroundTransparency: 1,
				Text: "AUTO HATCH",
				TextSize: 20,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),
				[0]: create("UIStroke")({
					Color: Theme.colors.textOutline,
					Thickness: 3,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
			[1]: SimButton({
				name: "AutoHatch",
				text: () => props.autoHatch() ? "ON" : "OFF",
				size: UDim2.fromOffset(142, 64),
				position: UDim2.fromOffset(71, 72),
				anchorPoint: new Vector2(0.5, 0.5),
				color: () => props.autoHatch() ? Color3.fromRGB(70, 200, 100) : Color3.fromRGB(225, 75, 75),
				gradient: () => props.autoHatch() ? Theme.gradients.green : Theme.gradients.red,
				strokeColor: Theme.colors.outline,
				textSize: 24,
				onClick: props.onToggleAuto,
			}),
		}),
	});

	return create("ScreenGui")({
		Name: "EggHatchControls",
		ResetOnSpawn: false,
		IgnoreGuiInset: true,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		Enabled: true,
		[0]: Window({
			name: "EggHatchWindow",
			title: "HATCH EGGS",
			size: UDim2.fromOffset(820, 230),
			visible: props.panelOpen,
			onClose: props.onClosePanel,
			children: [buttons],
		}),
	});
}

export function EggBillboard(props: EggBillboardProps) {
	return create("Folder")({
		Name: "EggInteractionUI",
		[0]: EggWorldBillboard(props),
		[1]: HatchControls(props),
	});
}
