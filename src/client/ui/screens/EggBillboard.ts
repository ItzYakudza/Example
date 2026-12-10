import { create, derive, effect, values } from "@rbxts/vide";
import { TweenService } from "@rbxts/services";
import { SimButton } from "client/ui/components/SimButton";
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

const HATCH_GRADIENTS = [Theme.gradients.green, Theme.gradients.blue, Theme.gradients.red];

function PetCard(egg: EggDefinition, pet: PetDefinition) {
	return create("Frame")({
		Name: egg.Id + "_" + pet.Id,
		Size: UDim2.fromScale(0.185, 0.94),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		LayoutOrder: egg.Pets.indexOf(pet),
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.eggBillboard.cardCorner) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.eggBillboard.cardStroke }),
		[2]: create("UIGradient")({ Color: Theme.gradients.gloss, Rotation: 90 }),
		[3]: PetViewport({
			name: pet.Id + "Preview",
			size: UDim2.fromScale(0.9, 0.58),
			position: UDim2.fromScale(0.5, 0.015),
			anchorPoint: new Vector2(0.5, 0),
		}, pet.Id),
		[4]: create("TextLabel")({
			Size: UDim2.fromScale(0.92, 0.13),
			Position: UDim2.fromScale(0.04, 0.62),
			BackgroundTransparency: 1,
			Text: pet.Name,
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextScaled: true,
			FontFace: Theme.fonts.bold,
			TextTruncate: Enum.TextTruncate.AtEnd,
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: Theme.eggBillboard.cardTextStroke }),
		}),
		[5]: create("TextLabel")({
			Size: UDim2.fromScale(0.92, 0.105),
			Position: UDim2.fromScale(0.04, 0.765),
			BackgroundTransparency: 1,
			Text: string.upper(pet.Rarity),
			TextColor3: Theme.rarity[pet.Rarity],
			TextScaled: true,
			FontFace: Theme.fonts.display,
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: Theme.eggBillboard.cardTextStroke }),
		}),
		[6]: create("TextLabel")({
			Size: UDim2.fromScale(0.92, 0.09),
			Position: UDim2.fromScale(0.04, 0.89),
			BackgroundTransparency: 1,
			Text: string.format("%.1f", getPetChance(egg, pet.Id)) + "%",
			TextColor3: Color3.fromRGB(225, 232, 250),
			TextScaled: true,
			FontFace: Theme.fonts.bold,
		}),
	});
}

function HatchButton(props: EggBillboardProps, count: number, index: number) {
	const disabled = () => props.freeSlots() < count || props.clicks() < (props.egg()?.Price ?? 0) * count;
	const text = derive(() => {
		const price = (props.egg()?.Price ?? 0) * count;
		return "x" + count + "\n" + tostring(price) + " CLICKS";
	});
	return SimButton({
		name: "HatchX" + count,
		text,
		size: UDim2.fromScale(0.3, 0.86),
		gradient: HATCH_GRADIENTS[index],
		textScaled: true,
		zIndex: 5,
		disabled,
		onClick: () => props.onHatch(count),
	});
}

function textLabel(name: string, text: string | (() => string), size: UDim2, position: UDim2, color: Color3, font: Font) {
	return create("TextLabel")({
		Name: name,
		Size: size,
		Position: position,
		BackgroundTransparency: 1,
		Text: text,
		TextColor3: color,
		TextScaled: true,
		FontFace: font,
		ZIndex: 3,
		[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: Theme.sizes.textStroke, LineJoinMode: Enum.LineJoinMode.Bevel }),
	});
}

/** Pet Simulator-style egg interaction: a compact E prompt opens the hatch selection panel. */
export function EggBillboard(props: EggBillboardProps) {
	const promptScale = new Instance("UIScale");
	const panelScale = new Instance("UIScale");
	promptScale.Scale = 1;
	panelScale.Scale = 0.82;
	let promptTween: Tween | undefined;
	let panelTween: Tween | undefined;

	const cards = values(
		() => props.egg()?.Pets ?? [],
		(pet) => PetCard(props.egg()!, pet),
	);

	const billboard = create("BillboardGui")({
		Name: "PetEggBillboard",
		Size: Theme.eggBillboard.panelSize,
		StudsOffsetWorldSpace: Theme.eggBillboard.worldOffset,
		AlwaysOnTop: true,
		Active: true,
		LightInfluence: 0,
		MaxDistance: 1000,
		Enabled: false,
		Adornee: props.adornee,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		[0]: create("Frame")({
			Name: "Prompt",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Active: true,
			Visible: () => props.visible() && !props.panelOpen(),
			[0]: promptScale,
			[1]: SimButton({
				name: "OpenEgg",
				text: "E   OPEN",
				size: Theme.eggBillboard.promptButtonSize,
				position: UDim2.fromScale(0.5, 0.5),
				anchorPoint: new Vector2(0.5, 0.5),
				gradient: Theme.gradients.green,
				textScaled: true,
				zIndex: 5,
				onClick: props.onTogglePanel,
			}),
		}),
		[1]: create("Frame")({
			Name: "Panel",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BorderSizePixel: 0,
			Active: true,
			Visible: () => props.visible() && props.panelOpen(),
			[0]: panelScale,
			[1]: create("UICorner")({ CornerRadius: new UDim(0, Theme.eggBillboard.panelCorner) }),
			[2]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.strokeStrong, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
			[3]: create("UIGradient")({ Color: new ColorSequence(Theme.colors.windowTop, Theme.colors.windowBottom), Rotation: 90 }),
			[4]: textLabel("EggTitle", () => string.upper(props.egg()?.Name ?? "EGG"),
				UDim2.fromScale(0.78, 0.12), UDim2.fromScale(0.11, 0.018), Color3.fromRGB(255, 255, 255), Theme.fonts.display),
			[5]: textLabel("EggPrice", () => (props.egg() ? tostring(props.egg()!.Price) + " CLICKS / EGG" : ""),
				UDim2.fromScale(0.8, 0.065), UDim2.fromScale(0.1, 0.135), Color3.fromRGB(255, 225, 125), Theme.fonts.bold),
			[6]: create("Frame")({
				Name: "Cards",
				Size: UDim2.fromScale(0.95, 0.45),
				Position: UDim2.fromScale(0.025, 0.22),
				BackgroundTransparency: 1,
				[0]: create("UIListLayout")({
					FillDirection: Enum.FillDirection.Horizontal,
					HorizontalAlignment: Enum.HorizontalAlignment.Center,
					VerticalAlignment: Enum.VerticalAlignment.Center,
					Padding: new UDim(0.01, 0),
					SortOrder: Enum.SortOrder.LayoutOrder,
				}),
				[1]: cards,
			}),
			[7]: textLabel("VariantChances",
				"NORMAL " + VARIANT_CHANCES.Normal + "%  •  GOLD " + VARIANT_CHANCES.Gold + "%  •  RAINBOW " + VARIANT_CHANCES.Rainbow + "%  •  SHINY " + SHINY_CHANCE + "%",
				UDim2.fromScale(0.95, 0.055), UDim2.fromScale(0.025, 0.68), Color3.fromRGB(220, 225, 250), Theme.fonts.bold),
			[8]: create("Frame")({
				Name: "Controls",
				Size: UDim2.fromScale(0.94, 0.17),
				Position: UDim2.fromScale(0.03, 0.755),
				BackgroundTransparency: 1,
				Active: true,
				[0]: create("UIListLayout")({
					FillDirection: Enum.FillDirection.Horizontal,
					HorizontalAlignment: Enum.HorizontalAlignment.Center,
					VerticalAlignment: Enum.VerticalAlignment.Center,
					Padding: new UDim(0.025, 0),
					SortOrder: Enum.SortOrder.LayoutOrder,
				}),
				[1]: HatchButton(props, HATCH_COUNTS[0], 0),
				[2]: HatchButton(props, HATCH_COUNTS[1], 1),
				[3]: HatchButton(props, HATCH_COUNTS[2], 2),
			}),
			[9]: SimButton({
				name: "AutoHatch",
				text: () => props.autoHatch() ? "AUTO ON" : "AUTO OFF",
				size: UDim2.fromScale(0.19, 0.09),
				position: UDim2.fromScale(0.025, 0.885),
				color: () => props.autoHatch() ? Theme.eggBillboard.autoOn : Theme.eggBillboard.autoOff,
				gradient: Theme.gradients.gloss,
				textScaled: true,
				zIndex: 5,
				onClick: props.onToggleAuto,
			}),
			[10]: textLabel("Status", props.status,
				UDim2.fromScale(0.68, 0.075), UDim2.fromScale(0.25, 0.895), Color3.fromRGB(220, 225, 250), Theme.fonts.bold),
			[11]: SimButton({
				name: "Close",
				text: "X",
				size: UDim2.fromScale(0.105, 0.105),
				position: UDim2.fromScale(0.88, 0.015),
				gradient: Theme.gradients.red,
				textScaled: true,
				zIndex: 7,
				onClick: props.onClosePanel,
			}),
		}),
	});

	billboard.Enabled = true;
	effect(() => {
		const opened = props.visible() && props.panelOpen();
		promptTween?.Cancel();
		panelTween?.Cancel();
		promptTween = TweenService.Create(
			promptScale,
			new TweenInfo(opened ? Theme.eggBillboard.animationClose : Theme.eggBillboard.animationOpen, Enum.EasingStyle.Back, opened ? Enum.EasingDirection.In : Enum.EasingDirection.Out),
			{ Scale: opened ? 0.72 : 1 },
		);
		panelTween = TweenService.Create(
			panelScale,
			new TweenInfo(opened ? Theme.eggBillboard.animationOpen : Theme.eggBillboard.animationClose, Enum.EasingStyle.Back, opened ? Enum.EasingDirection.Out : Enum.EasingDirection.In),
			{ Scale: opened ? 1 : 0.82 },
		);
		promptTween.Play();
		panelTween.Play();
	});

	return billboard;
}
