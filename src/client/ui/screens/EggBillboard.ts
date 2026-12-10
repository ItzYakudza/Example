import { create, derive, values } from "@rbxts/vide";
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
		Size: UDim2.fromOffset(112, 130),
		BackgroundTransparency: 1,
		LayoutOrder: egg.Pets.indexOf(pet),
		[0]: PetViewport({
			name: pet.Id + "Preview",
			size: UDim2.fromOffset(104, 104),
			position: UDim2.fromOffset(4, 0),
			backgroundColor: Color3.fromRGB(255, 255, 255),
			cornerRadius: 8,
		}, pet.Id),
		[1]: create("TextLabel")({
			Name: "Chance",
			Size: UDim2.fromOffset(112, 22),
			Position: UDim2.fromOffset(0, 106),
			BackgroundTransparency: 1,
			Text: string.format("%.1f", getPetChance(egg, pet.Id)) + "%",
			TextColor3: Color3.fromRGB(25, 25, 25),
			TextSize: 16,
			FontFace: Theme.fonts.bold,
		}),
	});
}

function HatchButton(props: EggBillboardProps, count: number, index: number) {
	const disabled = () => props.freeSlots() < count || props.clicks() < (props.egg()?.Price ?? 0) * count;
	const price = derive(() => (props.egg()?.Price ?? 0) * count);
	return SimButton({
		name: "HatchX" + count,
		text: () => "OPEN x" + count + "\\n" + tostring(price()) + " CLICKS",
		size: UDim2.fromOffset(176, 64),
		color: HATCH_COLORS[index],
		textSize: 18,
		textScaled: false,
		zIndex: 115,
		disabled,
		onClick: () => props.onHatch(count),
	});
}

function HatchPanel(props: EggBillboardProps) {
	const cards = values(
		() => props.egg()?.Pets ?? [],
		(pet) => PetChanceItem(props.egg()!, pet),
	);

	return create("Frame")({
		Name: "EggHatchPanel",
		Size: UDim2.fromOffset(800, 390),
		Position: UDim2.fromScale(0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		Visible: () => props.visible() && props.panelOpen(),
		ZIndex: 110,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 2 }),
		[2]: create("Frame")({
			Name: "PetGrid",
			Size: UDim2.fromOffset(752, 250),
			Position: UDim2.fromOffset(24, 18),
			BackgroundTransparency: 1,
			ZIndex: 111,
			[0]: create("UIGridLayout")({
				CellSize: UDim2.fromOffset(112, 130),
				CellPadding: UDim2.fromOffset(8, 4),
				FillDirection: Enum.FillDirection.Horizontal,
				FillDirectionMaxCells: 5,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				SortOrder: Enum.SortOrder.LayoutOrder,
			}),
			[1]: cards,
		}),
		[3]: create("Frame")({
			Name: "HatchControls",
			Size: UDim2.fromOffset(760, 72),
			Position: UDim2.fromOffset(20, 296),
			BackgroundTransparency: 1,
			ZIndex: 112,
			[0]: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				Padding: new UDim(0, 12),
				SortOrder: Enum.SortOrder.LayoutOrder,
			}),
			[1]: HatchButton(props, HATCH_COUNTS[0], 0),
			[2]: HatchButton(props, HATCH_COUNTS[1], 1),
			[3]: HatchButton(props, HATCH_COUNTS[2], 2),
			[4]: SimButton({
				name: "AutoHatch",
				text: () => props.autoHatch() ? "AUTO: ON" : "AUTO: OFF",
				size: UDim2.fromOffset(176, 64),
				color: () => props.autoHatch() ? Color3.fromRGB(80, 195, 110) : Color3.fromRGB(115, 120, 145),
				textSize: 18,
				zIndex: 5,
				onClick: props.onToggleAuto,
			}),
		}),
	});
}

/** Billboard contains only the circular E prompt; hatch selection is a separate ScreenGui. */
export function EggBillboard(props: EggBillboardProps) {
	const promptScale = new Instance("UIScale");
	promptScale.Scale = 1;

	const billboard = create("BillboardGui")({
		Name: "PetEggBillboard",
		Size: UDim2.fromOffset(64, 64),
		StudsOffsetWorldSpace: Theme.eggBillboard.worldOffset,
		AlwaysOnTop: true,
		Active: true,
		LightInfluence: 0,
		MaxDistance: 1000,
		Adornee: props.adornee,
		Enabled: true,
		[0]: create("Frame")({
			Name: "Prompt",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Visible: props.visible,
			[0]: promptScale,
			[1]: create("TextButton")({
				Name: "OpenEgg",
				Size: UDim2.fromScale(1, 1),
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BorderSizePixel: 0,
				AutoButtonColor: true,
				Text: "E",
				TextColor3: Color3.fromRGB(20, 20, 20),
				TextSize: 30,
				FontFace: Theme.fonts.display,
				Activated: props.onTogglePanel,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),
		}),
	});

	const screenGui = create("ScreenGui")({
		Name: "EggHatchScreen",
		ResetOnSpawn: false,
		IgnoreGuiInset: true,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		Enabled: true,
		[0]: HatchPanel(props),
	});

	return create("Folder")({
		Name: "EggInteractionUI",
		[0]: billboard,
		[1]: screenGui,
	});
}
