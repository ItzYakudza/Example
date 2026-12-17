import { Connector } from "shared/Connector";
import { getDevice } from "shared/utils/GetDevice";
import { cleanup, create, effect, source, values } from "@rbxts/vide";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Oops } from "client/ui/components/Oops";
import { Window } from "client/ui/components/Window";
import { Price } from "client/ui/components/Price";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { formatCompact } from "shared/utils/FormatNumber";
import { PetViewport } from "client/controllers/pets/PetVisuals";
import {
	EggDefinition, PetDefinition, getEggPets, getPetChance,
} from "shared/config/Pets";
import { HatchOption as HatchOptionData } from "shared/config/EggOpening";


const EGG_BILLBOARD_WORLD_OFFSET = new Vector3(0, 4.5, 0);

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
	const compact = egg.Pets.size() > 5;
	const itemWidth = compact ? 62 : 72;
	const imageWidth = compact ? 60 : 70;
	const visual = pet.Icon
		? create("ImageLabel")({
			Name: pet.Id + "Icon",
			Size: UDim2.fromOffset(imageWidth, 72),
			Position: UDim2.fromOffset(1, 0),
			BackgroundTransparency: 1,
			Image: pet.Icon,
			ScaleType: Enum.ScaleType.Fit,
		})
		: PetViewport({
			name: pet.Id + "Preview",
			size: UDim2.fromOffset(imageWidth, 72),
			position: UDim2.fromOffset(1, 0),
			backgroundColor: Color3.fromRGB(255, 255, 255),
			cornerRadius: 8,
		}, pet.Id);

	const item = create("Frame")({
		Name: pet.Id,
		Size: UDim2.fromOffset(itemWidth, 100),
		BackgroundTransparency: 1,
		Active: true,
		LayoutOrder: egg.Pets.indexOf(pet.Name),
		[0]: visual,
		[1]: create("TextLabel")({
			Name: "Chance",
			Size: UDim2.fromOffset(itemWidth, 24),
			Position: UDim2.fromOffset(0, 74),
			BackgroundTransparency: 1,
			Text: string.format("%.1f", getPetChance(egg, pet.Id)) + "%",
			TextColor3: Color3.fromRGB(25, 25, 25),
			TextSize: 15,
			FontFace: Theme.fonts.bold,
		}),
	}) as Frame;

	return item;
}

function HatchOption(
	props: EggBillboardProps,
	choice: number,
	option: () => HatchOptionData | undefined,
	optionIndex: () => number,
	visibleCount: () => number,
	selectionVisible: () => boolean,
) {
	const optionWidth = () => {
		const count = visibleCount();
		return count > 0 ? (712 - (count - 1) * 12) / count : 0;
	};
	const optionPosition = () => {
		const index = optionIndex();
		return index >= 0 ? index * (optionWidth() + 12) : 0;
	};
	const isVisible = () => selectionVisible() && option() !== undefined;

	return create("Frame")({
		Name: "HatchOption" + choice,
		Size: () => UDim2.fromOffset(optionWidth(), 116),
		Position: () => UDim2.fromOffset(optionPosition(), 10),
		BackgroundTransparency: 1,
		LayoutOrder: choice,
		Visible: isVisible,
		[0]: Price({
			name: "HatchPrice" + choice,
			icon: Assets.baseCurrency,
			value: () => option()?.Price === 0 ? 0 : formatCompact(option()?.Price ?? 0),
			height: 32,
			iconSize: 30,
			textSize: 32,
			fontFace: Theme.fonts.display,
			color: Color3.fromRGB(255, 255, 255),
			strokeColor: Theme.colors.textOutline,
			strokeThickness: 3,
			position: UDim2.fromScale(0.5, 0.16),
			visible: isVisible,
		}),
		[1]: FeatureButton({
			name: "HatchChoice" + choice,
			text: () => "Buy " + (option()?.Count ?? 1),
			size: new UDim2(1, 0, 0, 76),
			position: UDim2.fromOffset(0, 76),
			anchorPoint: new Vector2(0, 0.5),
			gradient: Theme.gradients.green,
			textSize: 35,
			visible: isVisible,
			onClick: () => props.onHatch(choice),
		}),
	});
}

function EggOpenButton(props: EggBillboardProps) {
	return FeatureButton({
		name: "OpenEgg",
		size: UDim2.fromOffset(76, 76),
		position: UDim2.fromOffset(205, 168),
		anchorPoint: new Vector2(0.5, 0.5),
		gradient: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(255, 255, 255)),
		faceTransparency: 0,
		outlineColor: Theme.colors.outline,
		outlineThickness: 2,
		cornerRadius: 38,
		lipHeight: 0,
		hoverScale: 1.08,
		pressScale: 0.9,
		content: create("TextLabel")({
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Text: () => (getDevice() === "Mobile" ? "Open" : "E"),
			TextSize: () => (getDevice() === "Mobile" ? 25 : 36),
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(40, 40, 40),
			ZIndex: 2,
		}),
		onClick: props.onOpenPanel,
	});
}
/** One world BillboardGui with a centered, evenly spaced pet grid and a large interaction prompt. */
export function EggWorldBillboard(props: EggBillboardProps) {
	const cards = values(
		() => {
			const egg = props.egg();
			return egg ? getEggPets(egg) : [];
		},
		(pet) => {
			const egg = props.egg();
			return egg ? PetChanceItem(egg, pet) : create("Frame")({});
		},
	);

	const billboard = create("BillboardGui")({
		Name: "PetEggBillboard",
		Size: UDim2.fromOffset(410, 218),
		StudsOffsetWorldSpace: EGG_BILLBOARD_WORLD_OFFSET,
		AlwaysOnTop: true,
		Active: true,
		LightInfluence: 0,
		MaxDistance: 35,
		Enabled: false,
		[0]: create("Frame")({
			Name: "EggBillboardContent",
			Size: UDim2.fromScale(1, 1),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			[2]: create("UIScale")({ Name: "ContentScale", Scale: 0 }),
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
					CellSize: () => (props.egg()?.Pets.size() ?? 0) > 5 ? UDim2.fromOffset(62, 100) : UDim2.fromOffset(72, 100),
					CellPadding: () => (props.egg()?.Pets.size() ?? 0) > 5 ? UDim2.fromOffset(4, 0) : UDim2.fromOffset(6, 0),
					FillDirection: Enum.FillDirection.Horizontal,
					FillDirectionMaxCells: 6,
					HorizontalAlignment: Enum.HorizontalAlignment.Center,
					VerticalAlignment: Enum.VerticalAlignment.Center,
					SortOrder: Enum.SortOrder.LayoutOrder,
				}),
				[4]: cards,
			}),
			[1]: EggOpenButton(props),
		}),
	});

	const content = billboard.FindFirstChild("EggBillboardContent") as Frame;
	const contentScale = content.FindFirstChild("ContentScale") as UIScale;
	let visibilityScope = new Connector();
	let visibilityGeneration = 0;
	let displayedAdornee: BasePart | undefined;
	let displayedVisible = false;
	const showInfo = new TweenInfo(0.22, Enum.EasingStyle.Back, Enum.EasingDirection.Out);
	const hideInfo = new TweenInfo(0.14, Enum.EasingStyle.Quad, Enum.EasingDirection.In);

	const playShow = (adornee: BasePart, generation: number) => {
		if (generation !== visibilityGeneration) return;
		// Attach first; only then enable and animate the billboard in world space.
		billboard.Adornee = adornee;
		displayedAdornee = adornee;
		contentScale.Scale = 0.01;
		billboard.Enabled = true;
		displayedVisible = true;
		visibilityScope.tween(contentScale, showInfo, { Scale: 1 });
	};

	effect(() => {
		const targetAdornee = props.adornee();
		const shouldShow = props.visible() && !props.panelOpen() && targetAdornee !== undefined;
		const generation = ++visibilityGeneration;
		visibilityScope.dispose();
		visibilityScope = new Connector();

		const needsHandoff = displayedVisible && (displayedAdornee !== targetAdornee || !shouldShow);
		if (needsHandoff) {
			// Keep the old Adornee until its hide animation has fully completed.
			visibilityScope.tween(contentScale, hideInfo, { Scale: 0.01 }, true, state => {
				if (state !== Enum.PlaybackState.Completed || generation !== visibilityGeneration) return;
				billboard.Enabled = false;
				contentScale.Scale = 0.01;
				displayedVisible = false;
				billboard.Adornee = targetAdornee;
				displayedAdornee = targetAdornee;
				if (shouldShow && targetAdornee) playShow(targetAdornee, generation);
			});
			return;
		}

		if (shouldShow && targetAdornee) {
			if (!displayedVisible || displayedAdornee !== targetAdornee) {
				playShow(targetAdornee, generation);
			} else {
				visibilityScope.tween(contentScale, showInfo, { Scale: 1 });
			}
			return;
		}

		// When already hidden, keep the target attached so the next appearance starts at the right egg.
		billboard.Adornee = targetAdornee;
		displayedAdornee = targetAdornee;
		contentScale.Scale = 0.01;
		billboard.Enabled = false;
		displayedVisible = false;
	});
	cleanup(() => {
		visibilityGeneration++;
		visibilityScope.dispose();
	});
	return billboard;
}

function sameHatchOption(left: HatchOptionData | undefined, right: HatchOptionData | undefined): boolean {
	return left === right || (
		left !== undefined && right !== undefined &&
		left.Choice === right.Choice &&
		left.Count === right.Count &&
		left.Price === right.Price &&
		left.Enabled === right.Enabled
	);
}

/** Purchase window: one persistent Frame with per-button reactive values. */
export function EggHatchWindow(props: EggBillboardProps) {
	const hasError = () => props.errorMessage() !== "";
	const selectionVisible = () => props.panelOpen() && !hasError();
	const displayedOptions = [
		source<HatchOptionData | undefined>(undefined),
		source<HatchOptionData | undefined>(undefined),
		source<HatchOptionData | undefined>(undefined),
	] as const;
	const displayedIndices = [source(-1), source(-1), source(-1)] as const;
	const displayedCount = source(0);
	const displayedEggName = source("Egg");

	// Do not subscribe to balances, inventory or egg data while the selection window is hidden.
	// Each option slot is updated independently, so a price/count change does not rebuild buttons or sibling slots.
	effect(() => {
		if (!selectionVisible()) return;

		const nextOptions = props.options();
		if (displayedCount() !== nextOptions.size()) displayedCount(nextOptions.size());

		for (let index = 0; index < displayedOptions.size(); index++) {
			const choice = index + 1;
			const nextIndex = nextOptions.findIndex((entry) => entry.Choice === choice);
			const nextOption = nextIndex >= 0 ? nextOptions[nextIndex] : undefined;
			if (!sameHatchOption(displayedOptions[index](), nextOption)) displayedOptions[index](nextOption);
			if (displayedIndices[index]() !== nextIndex) displayedIndices[index](nextIndex);
		}

		const nextEggName = props.egg()?.Name ?? "Egg";
		if (displayedEggName() !== nextEggName) displayedEggName(nextEggName);
	});

	const buttons = create("Frame")({
		Name: "HatchOptions",
		Size: new UDim2(1, 0, 0, 116),
		Position: UDim2.fromOffset(0, 330),
		BackgroundTransparency: 1,
		[0]: HatchOption(props, 1, displayedOptions[0], displayedIndices[0], displayedCount, selectionVisible),
		[1]: HatchOption(props, 2, displayedOptions[1], displayedIndices[1], displayedCount, selectionVisible),
		[2]: HatchOption(props, 3, displayedOptions[2], displayedIndices[2], displayedCount, selectionVisible),
	});

	const selectionContent = create("Frame")({
		Name: "HatchSelectionContent",
		Size: UDim2.fromScale(1, 1),
		Position: UDim2.fromOffset(0, 0),
		BackgroundTransparency: 1,
		[0]: create("ImageLabel")({
			Name: "EggIcon",
			Size: UDim2.fromOffset(180, 180),
			Position: UDim2.fromOffset(356, 120),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Image: Assets.eggOpener,
			ScaleType: Enum.ScaleType.Fit,
		}),
		[1]: buttons,
	});

	const title = create("TextLabel")({
		Name: "EggHatchTitle",
		Size: new UDim2(1, -130, 0, 76),
		Position: new UDim2(0.5, 0, 0, 4),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundTransparency: 1,
		Text: () => "Would you like to buy a\n" + displayedEggName() + "?",
		TextSize: 38,
		TextWrapped: true,
		FontFace: Theme.fonts.display,
		TextColor3: Color3.fromRGB(255, 255, 255),
		TextXAlignment: Enum.TextXAlignment.Center,
		[0]: create("UIStroke")({ Color: Color3.fromRGB(0, 0, 0), Thickness: Theme.sizes.textStrokeStrong + 0.5 }),
	});
	return Window({
		name: "EggHatchModal",
		size: UDim2.fromOffset(760, 560),
		visible: selectionVisible,
		instantClose: () => props.panelOpen() && hasError(),
		onClose: props.onClosePanel,
		title,
		children: [selectionContent],
	});
}

/** Error dialog: a second normal Frame, separate from the purchase window. */
export function EggHatchOops(props: EggBillboardProps) {
	const hasError = () => props.errorMessage() !== "";

	return Oops({
		message: props.errorMessage,
		visible: () => props.panelOpen() && hasError(),
		instantClose: () => props.panelOpen() && !hasError(),
		onClose: props.onClosePanel,
	});
}
