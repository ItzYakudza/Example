import { create, derive, effect, values } from "@rbxts/vide";
import { TweenService } from "@rbxts/services";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { Theme } from "client/ui/theme/Theme";
import { PetViewport } from "client/controllers/pets/PetVisuals";
import {
	EggDefinition, HATCH_COUNTS, PetDefinition, SHINY_CHANCE, VARIANT_CHANCES, getPetChance,
} from "shared/config/Pets";

export interface EggBillboardProps {
	egg: () => EggDefinition | undefined;
	adornee: () => BasePart | undefined;
	visible: () => boolean;
	panelOpen: () => boolean;
	clicks: () => number;
	freeSlots: () => number;
	status: () => string;
	autoHatch: () => boolean;
	onHatch: (count: number) => void;
	onToggleAuto: () => void;
	onTogglePanel: () => void;
	onClosePanel: () => void;
}

const HATCH_COLORS = [
	Color3.fromRGB(90, 205, 115),
	Color3.fromRGB(75, 160, 235),
	Color3.fromRGB(185, 125, 235),
];

function PetCard(egg: EggDefinition, pet: PetDefinition) {
	return create("Frame")({
		Name: egg.Id + "_" + pet.Id,
		Size: UDim2.fromOffset(112, 160),
		BackgroundColor3: Color3.fromRGB(35, 42, 75),
		BorderSizePixel: 0,
		LayoutOrder: egg.Pets.indexOf(pet),
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 2 }),
		[2]: PetViewport({
			name: pet.Id + "Preview",
			size: UDim2.fromOffset(104, 100),
			position: UDim2.fromOffset(4, 2),
		}, pet.Id),
		[3]: create("TextLabel")({
			Size: UDim2.fromScale(1, 0).add(UDim2.fromOffset(-8, 22)),
			Position: UDim2.fromOffset(4, 102),
			BackgroundTransparency: 1,
			Text: pet.Name,
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextSize: 15,
			FontFace: Theme.fonts.bold,
			TextTruncate: Enum.TextTruncate.AtEnd,
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 1 }),
		}),
		[4]: create("TextLabel")({
			Size: UDim2.fromScale(1, 0).add(UDim2.fromOffset(-8, 20)),
			Position: UDim2.fromOffset(4, 124),
			BackgroundTransparency: 1,
			Text: string.upper(pet.Rarity),
			TextColor3: Theme.rarity[pet.Rarity],
			TextSize: 14,
			FontFace: Theme.fonts.display,
		}),
		[5]: create("TextLabel")({
			Size: UDim2.fromScale(1, 0).add(UDim2.fromOffset(-8, 16)),
			Position: UDim2.fromOffset(4, 142),
			BackgroundTransparency: 1,
			Text: string.format("%.1f", getPetChance(egg, pet.Id)) + "%",
			TextColor3: Color3.fromRGB(225, 232, 250),
			TextSize: 12,
			FontFace: Theme.fonts.bold,
		}),
	});
}

function HatchButton(props: EggBillboardProps, count: number, index: number) {
	const disabled = () => props.freeSlots() < count || props.clicks() < (props.egg()?.Price ?? 0) * count;
	const price = derive(() => (props.egg()?.Price ?? 0) * count);
	return SimButton({
		name: "HatchX" + count,
		text: () => "OPEN x" + count + "\n" + tostring(price()) + " CLICKS",
		size: UDim2.fromOffset(190, 66),
		color: HATCH_COLORS[index],
		textSize: 19,
		textScaled: false,
		zIndex: 5,
		disabled,
		onClick: () => props.onHatch(count),
	});
}

function HatchPanel(props: EggBillboardProps) {
	const cards = values(
		() => props.egg()?.Pets ?? [],
		(pet) => PetCard(props.egg()!, pet),
	);
	const title = derive(() => string.upper(props.egg()?.Name ?? "EGG"));
	const chanceText = "NORMAL " + VARIANT_CHANCES.Normal + "%   •   GOLD " + VARIANT_CHANCES.Gold +
		"%   •   RAINBOW " + VARIANT_CHANCES.Rainbow + "%   •   SHINY " + SHINY_CHANCE + "%";

	const content = create("Frame")({
		Name: "EggHatchContent",
		Size: UDim2.fromOffset(720, 390),
		BackgroundTransparency: 1,
		[0]: create("TextLabel")({
			Name: "EggPrice",
			Size: UDim2.fromScale(1, 0).add(UDim2.fromOffset(-32, 28)),
			Position: UDim2.fromOffset(16, 0),
			BackgroundTransparency: 1,
			Text: () => (props.egg() ? tostring(props.egg()!.Price) + " CLICKS / EGG" : ""),
			TextColor3: Color3.fromRGB(255, 225, 125),
			TextSize: 18,
			FontFace: Theme.fonts.bold,
		}),
		[1]: create("Frame")({
			Name: "PetCards",
			Size: UDim2.fromScale(1, 0).add(UDim2.fromOffset(-24, 166)),
			Position: UDim2.fromOffset(12, 34),
			BackgroundTransparency: 1,
			[0]: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				Padding: new UDim(0, 8),
				SortOrder: Enum.SortOrder.LayoutOrder,
			}),
			[1]: cards,
		}),
		[2]: create("TextLabel")({
			Name: "VariantChances",
			Size: UDim2.fromScale(1, 0).add(UDim2.fromOffset(-24, 24)),
			Position: UDim2.fromOffset(12, 204),
			BackgroundTransparency: 1,
			Text: chanceText,
			TextColor3: Color3.fromRGB(220, 225, 250),
			TextSize: 14,
			FontFace: Theme.fonts.bold,
		}),
		[3]: create("Frame")({
			Name: "HatchButtons",
			Size: UDim2.fromScale(1, 0).add(UDim2.fromOffset(-24, 70)),
			Position: UDim2.fromOffset(12, 234),
			BackgroundTransparency: 1,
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
		}),
		[4]: SimButton({
			name: "AutoHatch",
			text: () => props.autoHatch() ? "AUTO: ON" : "AUTO: OFF",
			size: UDim2.fromOffset(150, 42),
			position: UDim2.fromOffset(12, 316),
			color: () => props.autoHatch() ? Color3.fromRGB(80, 195, 110) : Color3.fromRGB(115, 120, 145),
			textSize: 17,
			zIndex: 5,
			onClick: props.onToggleAuto,
		}),
		[5]: create("TextLabel")({
			Name: "Status",
			Size: UDim2.fromScale(1, 0).add(UDim2.fromOffset(-190, 42)),
			Position: UDim2.fromOffset(178, 316),
			BackgroundTransparency: 1,
			Text: props.status,
			TextColor3: Color3.fromRGB(225, 230, 250),
			TextSize: 16,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextWrapped: true,
		}),
	});

	return Window({
		name: "EggHatchWindow",
		title: title(),
		size: UDim2.fromOffset(800, 520),
		visible: () => props.visible() && props.panelOpen(),
		onClose: props.onClosePanel,
		backgroundTransparency: 0,
		children: [content],
	});
}

/**
 * The BillboardGui intentionally contains only the plain interaction prompt.
 * All hatch controls live in a normal ScreenGui built with Vide components.
 */
export function EggBillboard(props: EggBillboardProps) {
	const promptScale = new Instance("UIScale");
	promptScale.Scale = 1;
	let promptTween: Tween | undefined;

	const billboard = create("BillboardGui")({
		Name: "PetEggBillboard",
		Size: UDim2.fromOffset(180, 64),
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
			Visible: () => props.visible() && !props.panelOpen(),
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
				[0]: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
			}),
		}),
	});

	effect(() => {
		const visible = props.visible() && !props.panelOpen();
		promptTween?.Cancel();
		promptTween = TweenService.Create(
			promptScale,
			new TweenInfo(visible ? Theme.eggBillboard.animationOpen : Theme.eggBillboard.animationClose, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
			{ Scale: visible ? 1 : 0.75 },
		);
		promptTween.Play();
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
