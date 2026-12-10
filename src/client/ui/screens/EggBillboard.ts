import { create, derive, values } from "@rbxts/vide";

const UserInputService = game.GetService("UserInputService");
import { SimButton } from "client/ui/components/SimButton";
import { Theme } from "client/ui/theme/Theme";
import { PetViewport } from "client/controllers/pets/PetVisuals";
import {
	EggDefinition, HATCH_COUNTS, PetDefinition, getPetChance,
} from "shared/config/Pets";

export interface EggBillboardProps {
	egg: () => EggDefinition | undefined;
	adornee: () => BasePart | undefined;
	visible: () => boolean;
	panelOpen: () => boolean;
	clicks: () => number;
	freeSlots: () => number;
	autoHatch: () => boolean;
	onHatch: (count: number) => void;
	onToggleAuto: () => void;
	onTogglePanel: () => void;
}

const HATCH_COLORS = [
	Color3.fromRGB(90, 205, 115),
	Color3.fromRGB(75, 160, 235),
	Color3.fromRGB(185, 125, 235),
];

function PetChanceItem(egg: EggDefinition, pet: PetDefinition) {
	return create("Frame")({
		Name: pet.Id,
		Size: UDim2.fromOffset(60, 88),
		BackgroundTransparency: 1,
		LayoutOrder: egg.Pets.indexOf(pet),
		[0]: PetViewport({
			name: pet.Id + "Preview",
			size: UDim2.fromOffset(58, 60),
			position: UDim2.fromOffset(1, 0),
			backgroundColor: Color3.fromRGB(255, 255, 255),
			cornerRadius: 6,
		}, pet.Id),
		[1]: create("TextLabel")({
			Name: "Chance",
			Size: UDim2.fromOffset(60, 22),
			Position: UDim2.fromOffset(0, 62),
			BackgroundTransparency: 1,
			Text: string.format("%.1f", getPetChance(egg, pet.Id)) + "%",
			TextColor3: Color3.fromRGB(25, 25, 25),
			TextSize: 14,
			FontFace: Theme.fonts.bold,
		}),
	});
}

function HatchButton(props: EggBillboardProps, count: number, index: number) {
	const disabled = () => props.freeSlots() < count || props.clicks() < (props.egg()?.Price ?? 0) * count;
	return SimButton({
		name: "HatchX" + count,
		text: "OPEN x" + count,
		size: UDim2.fromOffset(150, 58),
		color: HATCH_COLORS[index],
		textSize: 20,
		zIndex: 5,
		disabled,
		onClick: () => props.onHatch(count),
	});
}

/** One world BillboardGui: pet odds above the egg and the E prompt below the grid. */
function EggWorldBillboard(props: EggBillboardProps) {
	const cards = values(
		() => props.egg()?.Pets ?? [],
		(pet) => {
			const egg = props.egg();
			return egg ? PetChanceItem(egg, pet) : create("Frame")({});
		},
	);

	return create("BillboardGui")({
		Name: "PetEggBillboard",
		Size: UDim2.fromOffset(330, 174),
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
				Size: UDim2.fromOffset(326, 104),
				Position: UDim2.fromOffset(2, 0),
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BorderSizePixel: 0,
				[0]: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
				[1]: create("UIStroke")({ Color: Color3.fromRGB(30, 30, 30), Thickness: 1 }),
				[2]: create("UIPadding")({
					PaddingTop: new UDim(0, 7),
					PaddingBottom: new UDim(0, 7),
					PaddingLeft: new UDim(0, 7),
					PaddingRight: new UDim(0, 7),
				}),
				[3]: create("UIGridLayout")({
					CellSize: UDim2.fromOffset(60, 88),
					CellPadding: UDim2.fromOffset(4, 0),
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
				Size: UDim2.fromOffset(54, 54),
				Position: UDim2.fromOffset(165, 116),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BorderSizePixel: 0,
				AutoButtonColor: true,
				Text: () => UserInputService.TouchEnabled && !UserInputService.KeyboardEnabled ? "Open" : "E",
				TextColor3: Color3.fromRGB(20, 20, 20),
				TextSize: () => UserInputService.TouchEnabled && !UserInputService.KeyboardEnabled ? 18 : 28,
				FontFace: Theme.fonts.display,
				Active: true,
				Selectable: true,
				Activated: props.onTogglePanel,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),
		}),
	});
}

/** The on-screen Vide UI contains only the three hatch counts and the Auto toggle. */
function HatchControls(props: EggBillboardProps) {
	return create("ScreenGui")({
		Name: "EggHatchControls",
		ResetOnSpawn: false,
		IgnoreGuiInset: true,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		Enabled: true,
		[0]: create("Frame")({
			Name: "Controls",
			Size: UDim2.fromOffset(650, 70),
			Position: UDim2.fromScale(0.5, 0.82),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Visible: props.panelOpen,
			[0]: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				Padding: new UDim(0, 10),
				SortOrder: Enum.SortOrder.LayoutOrder,
			}),
			[1]: HatchButton(props, HATCH_COUNTS[0], 0),
			[2]: HatchButton(props, HATCH_COUNTS[1], 1),
			[3]: HatchButton(props, HATCH_COUNTS[2], 2),
			[4]: SimButton({
				name: "AutoHatch",
				text: () => props.autoHatch() ? "AUTO: ON" : "AUTO: OFF",
				size: UDim2.fromOffset(150, 58),
				color: () => props.autoHatch() ? Color3.fromRGB(80, 195, 110) : Color3.fromRGB(115, 120, 145),
				textSize: 18,
				zIndex: 5,
				onClick: props.onToggleAuto,
			}),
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
