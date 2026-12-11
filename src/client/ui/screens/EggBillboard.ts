import { create, derive, effect, values } from "@rbxts/vide";
import { TweenService } from "@rbxts/services";
import { SimButton } from "client/ui/components/SimButton";
import { KeyHint } from "client/ui/components/KeyHint";
import { Theme } from "client/ui/theme/Theme";
import { PetViewport } from "client/controllers/pets/PetVisuals";
import { EggDefinition, PetDefinition, SHINY_CHANCE, VARIANT_CHANCES, getPetChance } from "shared/config/Pets";
import { HATCH_COUNT_KEYS, HATCH_PANEL_COUNTS, HATCH_PANEL_KEY, HATCH_TEXT } from "shared/config/Hatching";
import { formatCompact } from "shared/utils/FormatNumber";

const PROMPT_BILLBOARD_SIZE = UDim2.fromOffset(300, 100);
const PROMPT_BUTTON_SIZE = UDim2.fromOffset(270, 66);
const PANEL_BILLBOARD_SIZE = UDim2.fromOffset(620, 410);
const PANEL_SIZE = UDim2.fromOffset(580, 372);
const CARD_SIZE = UDim2.fromOffset(100, 122);
const COUNT_BUTTON_SIZE = UDim2.fromOffset(172, 98);
const COUNT_GRADIENTS = [Theme.gradients.green, Theme.gradients.blue, Theme.gradients.red];
const BILLBOARD_MAX_DISTANCE = 1000;

const COLOR_AUTO_ON = Color3.fromRGB(90, 230, 110);
const COLOR_AUTO_OFF = Color3.fromRGB(205, 85, 95);
const COLOR_PRICE = Color3.fromRGB(255, 255, 255);
const COLOR_PRICE_LOCKED = Color3.fromRGB(255, 175, 175);
const COLOR_CHANCES = Color3.fromRGB(220, 225, 250);
const COLOR_STATUS = Color3.fromRGB(205, 215, 245);

/** Pops the element in and out with the shared egg billboard motion. */
function bindPop(scale: UIScale, visible: () => boolean) {
	let tween: Tween | undefined;
	effect(() => {
		const show = visible();
		tween?.Cancel();
		tween = TweenService.Create(
			scale,
			new TweenInfo(
				show ? Theme.eggBillboard.animationOpen : Theme.eggBillboard.animationClose,
				show ? Enum.EasingStyle.Back : Enum.EasingStyle.Quad,
				show ? Enum.EasingDirection.Out : Enum.EasingDirection.In,
			),
			{ Scale: show ? 1 : 0 },
		);
		tween.Play();
	});
}

// ---------------------------------------------------------------------------
// Prompt: small "[E] OPEN <egg>" button above the egg
// ---------------------------------------------------------------------------
export interface EggPromptProps {
	egg: () => EggDefinition | undefined;
	adornee: () => BasePart | undefined;
	visible: () => boolean;
	onOpen: () => void;
}

export function EggPrompt(props: EggPromptProps) {
	const scale = new Instance("UIScale");
	scale.Scale = 0;
	bindPop(scale, props.visible);

	const content = create("Frame")({
		Name: "PromptContent",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			Padding: new UDim(0, 12),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		[1]: KeyHint({ key: HATCH_PANEL_KEY, size: 44, layoutOrder: 1, zIndex: 6 }),
		[2]: create("TextLabel")({
			Name: "PromptText",
			Size: UDim2.fromOffset(160, 50),
			BackgroundTransparency: 1,
			LayoutOrder: 2,
			Text: () => HATCH_TEXT.Prompt + "\n" + string.upper(props.egg()?.Name ?? ""),
			TextSize: 22,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextTruncate: Enum.TextTruncate.AtEnd,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			ZIndex: 6,
			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: Theme.sizes.textStroke,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	});

	return create("BillboardGui")({
		Name: "EggPrompt",
		Size: PROMPT_BILLBOARD_SIZE,
		SizeOffset: new Vector2(0, 0.5),
		StudsOffsetWorldSpace: Theme.eggBillboard.worldOffset,
		AlwaysOnTop: true,
		Active: true,
		LightInfluence: 0,
		MaxDistance: BILLBOARD_MAX_DISTANCE,
		Adornee: props.adornee,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		[0]: create("Frame")({
			Name: "Anchor",
			Size: UDim2.fromScale(1, 1),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			[0]: scale,
			[1]: SimButton({
				name: "OpenPanel",
				text: "",
				size: PROMPT_BUTTON_SIZE,
				position: UDim2.fromScale(0.5, 0.5),
				anchorPoint: new Vector2(0.5, 0.5),
				gradient: Theme.gradients.green,
				strokeColor: Theme.colors.outline,
				zIndex: 5,
				content,
				onClick: props.onOpen,
			}),
		}),
	});
}

// ---------------------------------------------------------------------------
// Panel: pets of the egg + three hatch buttons
// ---------------------------------------------------------------------------
export interface EggHatchPanelProps {
	egg: () => EggDefinition | undefined;
	adornee: () => BasePart | undefined;
	visible: () => boolean;
	clicks: () => number;
	freeSlots: () => number;
	status: () => string;
	autoHatch: () => boolean;
	onHatch: (count: number) => void;
	onToggleAuto: () => void;
	onClose: () => void;
}

function PetCard(egg: EggDefinition, pet: PetDefinition) {
	return create("Frame")({
		Name: egg.Id + "_" + pet.Id,
		Size: CARD_SIZE,
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		BorderSizePixel: 0,
		LayoutOrder: egg.Pets.indexOf(pet),
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerPanel) }),
		[1]: create("UIStroke")({ Color: Theme.rarity[pet.Rarity], Thickness: Theme.sizes.stroke - 1 }),
		[2]: create("UIGradient")({ Color: Theme.gradients.gloss, Rotation: 90 }),
		[3]: PetViewport({
			name: pet.Id + "Preview",
			size: UDim2.fromOffset(86, 62),
			position: UDim2.fromComponents(0.5, 0, 0, 5),
			anchorPoint: new Vector2(0.5, 0),
		}, pet.Id),
		[4]: create("TextLabel")({
			Size: UDim2.fromComponents(1, -6, 0, 18),
			Position: UDim2.fromOffset(3, 70),
			BackgroundTransparency: 1,
			Text: pet.Name,
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextSize: 15,
			FontFace: Theme.fonts.bold,
			TextTruncate: Enum.TextTruncate.AtEnd,
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
		}),
		[5]: create("TextLabel")({
			Size: UDim2.fromComponents(1, -6, 0, 14),
			Position: UDim2.fromOffset(3, 89),
			BackgroundTransparency: 1,
			Text: string.upper(pet.Rarity),
			TextColor3: Theme.rarity[pet.Rarity],
			TextSize: 12,
			FontFace: Theme.fonts.display,
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
		}),
		[6]: create("TextLabel")({
			Size: UDim2.fromComponents(1, -6, 0, 16),
			Position: UDim2.fromOffset(3, 103),
			BackgroundTransparency: 1,
			Text: string.format("%.1f", getPetChance(egg, pet.Id)) + "%",
			TextColor3: Color3.fromRGB(225, 232, 250),
			TextSize: 14,
			FontFace: Theme.fonts.bold,
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 1.5 }),
		}),
	});
}

function CountButton(props: EggHatchPanelProps, count: number, index: number) {
	const hasSlots = derive(() => props.freeSlots() >= count);
	const affordable = derive(() => {
		const egg = props.egg();
		return egg !== undefined && hasSlots() && props.clicks() >= egg.Price * count;
	});
	const detail = derive(() => {
		const egg = props.egg();
		if (!egg) return "";
		if (!hasSlots()) return HATCH_TEXT.NeedSlots;
		return formatCompact(egg.Price * count) + " " + HATCH_TEXT.Clicks;
	});

	const content = create("Frame")({
		Name: "CountContent",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		[0]: KeyHint({ key: HATCH_COUNT_KEYS[index], size: 28, position: UDim2.fromOffset(8, 8), zIndex: 6 }),
		[1]: create("TextLabel")({
			Name: "Count",
			Size: UDim2.fromScale(1, 0.56),
			Position: UDim2.fromScale(0, 0.04),
			BackgroundTransparency: 1,
			Text: "x" + count,
			TextSize: 44,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			ZIndex: 6,
			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: Theme.sizes.textStrokeStrong,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
		[2]: create("TextLabel")({
			Name: "Detail",
			Size: UDim2.fromScale(1, 0.3),
			Position: UDim2.fromScale(0, 0.64),
			BackgroundTransparency: 1,
			Text: detail,
			TextSize: 17,
			FontFace: Theme.fonts.bold,
			TextColor3: () => (affordable() ? COLOR_PRICE : COLOR_PRICE_LOCKED),
			ZIndex: 6,
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2.5 }),
		}),
	});

	return SimButton({
		name: "HatchX" + count,
		text: "",
		size: COUNT_BUTTON_SIZE,
		layoutOrder: index,
		gradient: COUNT_GRADIENTS[index % COUNT_GRADIENTS.size()],
		strokeColor: Theme.colors.outline,
		zIndex: 5,
		disabled: () => !affordable(),
		content,
		onClick: () => props.onHatch(count),
	});
}

function label(name: string, text: string | (() => string), size: UDim2, position: UDim2, color: Color3, font: Font, textSize: number) {
	return create("TextLabel")({
		Name: name,
		Size: size,
		Position: position,
		BackgroundTransparency: 1,
		Text: text,
		TextColor3: color,
		TextSize: textSize,
		TextXAlignment: Enum.TextXAlignment.Left,
		FontFace: font,
		ZIndex: 3,
		[0]: create("UIStroke")({
			Color: Theme.colors.textOutline,
			Thickness: Theme.sizes.textStroke,
			LineJoinMode: Enum.LineJoinMode.Bevel,
		}),
	});
}

/** World-space hatch panel opened from the prompt. Pet cards exist only for the egg being looked at. */
export function EggHatchPanel(props: EggHatchPanelProps) {
	const scale = new Instance("UIScale");
	scale.Scale = 0;
	bindPop(scale, props.visible);

	const cards = values(
		() => props.egg()?.Pets ?? [],
		(pet) => PetCard(props.egg()!, pet),
	);

	const countButtons: Record<number, Instance> = {};
	for (let i = 0; i < HATCH_PANEL_COUNTS.size(); i++) countButtons[i + 1] = CountButton(props, HATCH_PANEL_COUNTS[i], i);

	return create("BillboardGui")({
		Name: "EggHatchPanel",
		Size: PANEL_BILLBOARD_SIZE,
		SizeOffset: new Vector2(0, 0.5),
		StudsOffsetWorldSpace: Theme.eggBillboard.worldOffset,
		AlwaysOnTop: true,
		Active: true,
		LightInfluence: 0,
		MaxDistance: BILLBOARD_MAX_DISTANCE,
		Adornee: props.adornee,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		[0]: create("Frame")({
			Name: "Panel",
			Size: PANEL_SIZE,
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BorderSizePixel: 0,
			Active: true,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerWindow) }),
			[1]: create("UIStroke")({
				Color: Theme.colors.outline,
				Thickness: Theme.sizes.strokeStrong,
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			}),
			[2]: create("UIGradient")({
				Color: new ColorSequence(Theme.colors.windowTop, Theme.colors.windowBottom),
				Rotation: 90,
			}),
			[3]: scale,
			[4]: label("EggTitle", () => string.upper(props.egg()?.Name ?? ""),
				UDim2.fromOffset(360, 44), UDim2.fromOffset(20, 10), Color3.fromRGB(255, 255, 255), Theme.fonts.display, 34),
			[5]: SimButton({
				name: "AutoHatch",
				text: () => HATCH_TEXT.Auto + " " + (props.autoHatch() ? HATCH_TEXT.On : HATCH_TEXT.Off),
				size: UDim2.fromOffset(118, 42),
				position: UDim2.fromComponents(1, -66, 0, 12),
				anchorPoint: new Vector2(1, 0),
				textSize: 18,
				color: () => (props.autoHatch() ? COLOR_AUTO_ON : COLOR_AUTO_OFF),
				strokeColor: Theme.colors.outline,
				zIndex: 5,
				onClick: props.onToggleAuto,
			}),
			[6]: SimButton({
				name: "ClosePanel",
				text: HATCH_TEXT.Close,
				size: UDim2.fromOffset(42, 42),
				position: UDim2.fromComponents(1, -14, 0, 12),
				anchorPoint: new Vector2(1, 0),
				textSize: 24,
				gradient: Theme.gradients.red,
				color: Color3.fromRGB(255, 255, 255),
				strokeColor: Theme.colors.outline,
				zIndex: 5,
				onClick: props.onClose,
			}),
			[7]: create("Frame")({
				Name: "Cards",
				Size: UDim2.fromOffset(540, 122),
				Position: UDim2.fromOffset(20, 62),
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
			[8]: create("TextLabel")({
				Name: "VariantChances",
				Size: UDim2.fromOffset(540, 22),
				Position: UDim2.fromOffset(20, 190),
				BackgroundTransparency: 1,
				Text: "NORMAL " + VARIANT_CHANCES.Normal + "%  •  GOLD " + VARIANT_CHANCES.Gold + "%  •  RAINBOW " +
					VARIANT_CHANCES.Rainbow + "%  •  SHINY " + SHINY_CHANCE + "%",
				TextColor3: COLOR_CHANCES,
				TextSize: 15,
				FontFace: Theme.fonts.bold,
				ZIndex: 3,
				[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
			}),
			[9]: create("Frame")({
				Name: "Controls",
				Size: UDim2.fromOffset(540, 100),
				Position: UDim2.fromOffset(20, 218),
				BackgroundTransparency: 1,
				Active: true,
				[0]: create("UIListLayout")({
					FillDirection: Enum.FillDirection.Horizontal,
					HorizontalAlignment: Enum.HorizontalAlignment.Center,
					VerticalAlignment: Enum.VerticalAlignment.Center,
					Padding: new UDim(0, 12),
					SortOrder: Enum.SortOrder.LayoutOrder,
				}),
				...countButtons,
			}),
			[10]: create("TextLabel")({
				Name: "Status",
				Size: UDim2.fromOffset(540, 30),
				Position: UDim2.fromOffset(20, 328),
				BackgroundTransparency: 1,
				Text: props.status,
				TextColor3: COLOR_STATUS,
				TextSize: 18,
				FontFace: Theme.fonts.bold,
				ZIndex: 3,
				[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
			}),
		}),
	});
}
