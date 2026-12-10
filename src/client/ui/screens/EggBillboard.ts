import { create, derive, effect, values } from "@rbxts/vide";
import { TweenService } from "@rbxts/services";
import { SimButton } from "client/ui/components/SimButton";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
import { Theme } from "client/ui/theme/Theme";
import { PetViewport } from "client/controllers/pets/PetVisuals";
import {
	EGG_INTERACTION_DISTANCE, EggDefinition, HATCH_COUNTS, PetDefinition, SHINY_CHANCE, VARIANT_CHANCES, getPetChance,
} from "shared/config/Pets";

export interface EggBillboardProps {
	egg: () => EggDefinition | undefined;
	adornee: () => BasePart | undefined;
	visible: () => boolean;
	clicks: () => number;
	freeSlots: () => number;
	status: () => string;
	autoHatch: () => boolean;
	onHatch: (count: number) => void;
	onToggleAuto: () => void;
}

const HATCH_KEYS = ["E", "F", "G"];
const HATCH_GRADIENTS = [Theme.gradients.green, Theme.gradients.blue, Theme.gradients.red];

function PetCard(egg: EggDefinition, pet: PetDefinition) {
	return create("Frame")({
		Name: egg.Id + "_" + pet.Id,
		Size: UDim2.fromScale(0.18, 0.92),
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		LayoutOrder: egg.Pets.indexOf(pet),
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerPanel) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.stroke }),
		[2]: create("UIGradient")({ Color: Theme.gradients.gloss, Rotation: 90 }),
		[3]: PetViewport({
			name: pet.Id + "Preview",
			size: UDim2.fromScale(0.875, 0.53),
			position: UDim2.fromScale(0.5, 0.03),
			anchorPoint: new Vector2(0.5, 0),
		}, pet.Id),
		[4]: create("TextLabel")({
			Size: UDim2.fromScale(0.9375, 0.12),
			Position: UDim2.fromScale(0.03125, 0.578),
			BackgroundTransparency: 1,
			Text: pet.Name,
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextScaled: true,
			FontFace: Theme.fonts.bold,
			TextTruncate: Enum.TextTruncate.AtEnd,
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
		}),
		[5]: create("TextLabel")({
			Size: UDim2.fromScale(0.9375, 0.0964),
			Position: UDim2.fromScale(0.03125, 0.717),
			BackgroundTransparency: 1,
			Text: string.upper(pet.Rarity),
			TextColor3: Theme.rarity[pet.Rarity],
			TextScaled: true,
			FontFace: Theme.fonts.display,
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
		}),
		[6]: create("TextLabel")({
			Size: UDim2.fromScale(0.9375, 0.0964),
			Position: UDim2.fromScale(0.03125, 0.843),
			BackgroundTransparency: 1,
			Text: string.format("%.1f", getPetChance(egg, pet.Id)) + "%",
			TextColor3: Color3.fromRGB(225, 232, 250),
			TextScaled: true,
			FontFace: Theme.fonts.bold,
		}),
	});
}

function AutoSwitch(props: EggBillboardProps) {
	const animation = useButtonAnimation();
	return create("Frame")({
		Name: "AutoHatchSwitch",
		Size: UDim2.fromScale(0.17, 0.86),
		BackgroundTransparency: 1,
		[0]: create("UIScale")({ Scale: animation.scale }),
		[1]: create("TextButton")({
			Name: "Button",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BorderSizePixel: 0,
			AutoButtonColor: false,
			Text: "",
			Active: true,
			Selectable: true,
			Activated: () => props.onToggleAuto(),
			MouseEnter: animation.hover,
			MouseLeave: animation.idle,
			MouseButton1Down: animation.press,
			MouseButton1Up: animation.hover,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
			[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 3, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
			[2]: create("UIGradient")({ Color: () => (props.autoHatch() ? Theme.gradients.green : Theme.gradients.red), Rotation: 90 }),
			[3]: create("TextLabel")({
				Name: "State",
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: () => "AUTO\n" + (props.autoHatch() ? "ON" : "OFF"),
				TextScaled: true,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),
				ZIndex: 2,
				[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 3, LineJoinMode: Enum.LineJoinMode.Bevel }),
			}),
		}),
	});
}

function HatchButton(props: EggBillboardProps, count: number, index: number) {
	const label = derive(() => {
		const egg = props.egg();
		const price = egg ? egg.Price * count : 0;
		const detail = props.freeSlots() < count ? "NEED " + count + " SLOTS" : tostring(price) + " CLICKS";
		return HATCH_KEYS[index] + "  •  x" + count + "\n" + detail;
	});
	return SimButton({
		name: "HatchX" + count,
		text: label,
		size: UDim2.fromScale(0.207, 0.86),
		gradient: HATCH_GRADIENTS[index],
		textScaled: true,
		zIndex: 5,
		onClick: () => props.onHatch(count),
	});
}

function label(name: string, text: string | (() => string), size: UDim2, position: UDim2, color: Color3, font: Font) {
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
		[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 3, LineJoinMode: Enum.LineJoinMode.Bevel }),
	});
}

/** World-space hatch menu shown above the nearest egg. Cards exist only for the egg being looked at. */
export function EggBillboard(props: EggBillboardProps) {
	const panelScale = new Instance("UIScale");
	panelScale.Scale = 0;
	const cards = values(
		() => props.egg()?.Pets ?? [],
		(pet) => PetCard(props.egg()!, pet),
	);

	const billboard = create("BillboardGui")({
		Name: "PetEggBillboard",
		Size: UDim2.fromScale(5.6, 3.94),
		StudsOffsetWorldSpace: new Vector3(0, 6, 0),
		AlwaysOnTop: true,
		Active: true,
		LightInfluence: 0,
		MaxDistance: EGG_INTERACTION_DISTANCE + 8,
		Enabled: false,
		Adornee: props.adornee,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		[0]: create("Frame")({
			Name: "Panel",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BorderSizePixel: 0,
			Active: true,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerWindow) }),
			[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.strokeStrong, ApplyStrokeMode: Enum.ApplyStrokeMode.Border }),
			[2]: create("UIGradient")({ Color: new ColorSequence(Theme.colors.windowTop, Theme.colors.windowBottom), Rotation: 90 }),
			[3]: label("EggTitle", () => string.upper(props.egg()?.Name ?? "EGG"),
				UDim2.fromScale(0.946, 0.137), UDim2.fromScale(0.027, 0.013), Color3.fromRGB(255, 255, 255), Theme.fonts.display),
			[4]: label("EggPrice", () => (props.egg() ? tostring(props.egg()!.Price) + " CLICKS / EGG" : ""),
				UDim2.fromScale(0.946, 0.066), UDim2.fromScale(0.027, 0.147), Color3.fromRGB(255, 225, 125), Theme.fonts.bold),
			[5]: create("Frame")({
				Name: "Cards",
				Size: UDim2.fromScale(0.95, 0.442),
				Position: UDim2.fromScale(0.025, 0.244),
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
			[6]: label("VariantChances",
				"NORMAL " + VARIANT_CHANCES.Normal + "%  •  GOLD " + VARIANT_CHANCES.Gold + "%  •  RAINBOW " + VARIANT_CHANCES.Rainbow + "%  •  SHINY " + SHINY_CHANCE + "%",
				UDim2.fromScale(0.95, 0.056), UDim2.fromScale(0.025, 0.69), Color3.fromRGB(220, 225, 250), Theme.fonts.bold),
			[7]: create("Frame")({
				Name: "Controls",
				Size: UDim2.fromScale(0.95, 0.168),
				Position: UDim2.fromScale(0.025, 0.761),
				BackgroundTransparency: 1,
				Active: true,
				[0]: create("UIListLayout")({
					FillDirection: Enum.FillDirection.Horizontal,
					HorizontalAlignment: Enum.HorizontalAlignment.Center,
					VerticalAlignment: Enum.VerticalAlignment.Center,
					Padding: new UDim(0.014, 0),
					SortOrder: Enum.SortOrder.LayoutOrder,
				}),
				[1]: HatchButton(props, HATCH_COUNTS[0], 0),
				[2]: HatchButton(props, HATCH_COUNTS[1], 1),
				[3]: HatchButton(props, HATCH_COUNTS[2], 2),
				[4]: AutoSwitch(props),
			}),
			[8]: label("Status", props.status,
				UDim2.fromScale(0.95, 0.051), UDim2.fromScale(0.025, 0.939), Color3.fromRGB(205, 215, 245), Theme.fonts.bold),
			[9]: panelScale,
		}),
	});

	let visibilityTween: Tween | undefined;
	let visibilityGeneration = 0;
	effect(() => {
		const visible = props.visible();
		const generation = ++visibilityGeneration;
		visibilityTween?.Cancel();

		// mount() parents the BillboardGui after this component factory returns.
		// Defer the tween so the first animation starts only after it is in the world.
		task.defer(() => {
			if (generation !== visibilityGeneration || !billboard.Parent) return;

			if (visible) {
				billboard.Enabled = true;
				panelScale.Scale = 0;
				visibilityTween = TweenService.Create(
					panelScale,
					new TweenInfo(0.3, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
					{ Scale: 1 },
				);
				visibilityTween.Play();
				return;
			}

			if (!billboard.Enabled) return;
			visibilityTween = TweenService.Create(
				panelScale,
				new TweenInfo(0.2, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
				{ Scale: 0 },
			);
			const tween = visibilityTween;
			tween.Completed.Connect((state) => {
				if (state === Enum.PlaybackState.Completed && generation === visibilityGeneration) {
					billboard.Enabled = false;
				}
			});
			tween.Play();
		});
	});

	return billboard;
}
