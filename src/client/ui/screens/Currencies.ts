import { ProgressBar } from "client/ui/components/ProgressBar";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { rebirthCost } from "shared/config/Economy";
import { tween } from "client/ui/utils/tween";
import { cleanup, create, source } from "@rbxts/vide";
import { onFrame } from "client/ui/utils/frameLoop";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { createCounter } from "client/ui/utils/animateNumber";
import { createRollingText } from "client/ui/utils/rollingText";
import { formatCompact } from "shared/utils/FormatNumber";
import { UiStore } from "client/ui/stores/UiStore";
import { Connector } from "shared/Connector";

type StatKey = "Rebirths" | "Clicks" | "Gems";

const CURRENCY_GRADIENTS = {
	rebirths: new ColorSequence([
		new ColorSequenceKeypoint(0, Color3.fromRGB(255, 242, 255)),
		new ColorSequenceKeypoint(0.5, Color3.fromRGB(225, 190, 255)),
		new ColorSequenceKeypoint(1, Color3.fromRGB(145, 105, 235)),
	]),
	clicks: new ColorSequence([
		new ColorSequenceKeypoint(0, Color3.fromRGB(255, 250, 175)),
		new ColorSequenceKeypoint(0.5, Color3.fromRGB(255, 213, 95)),
		new ColorSequenceKeypoint(1, Color3.fromRGB(240, 145, 25)),
	]),
};

/** Плавно догоняющий счётчик, синхронизированный с PlayerData. */
function useAnimatedStat(key: StatKey) {
	const display = source(0);
	const counter = createCounter(0, (value) => display(value), 5);
	const pulseTarget = source(1);
	const [pulse] = tween(pulseTarget, 0.1);
	let pulseGeneration = 0;
	const lifecycle = new Connector();

	const disconnect = PlayerDataController.onChanged.connect((data, action) => {
		if (action.Type === "Init") {
			counter.set(data[key], true);
			return;
		}
		if (action.Path[0] === key && typeIs(action.Value, "number")) {
			counter.set(action.Value);
			if (action.Delta !== undefined && action.Delta > 0) {
				const generation = ++pulseGeneration;
				pulseTarget(1.12);
				lifecycle.delay(0.06, () => {
					if (generation === pulseGeneration) pulseTarget(1);
				});
			}
		}
	});

	cleanup(() => {
		disconnect();
		pulseGeneration++;
		lifecycle.dispose();
		counter.destroy();
	});

	if (PlayerDataController.isReady()) {
		counter.set(PlayerDataController.get<number>([key]) ?? 0, true);
	}

	return { text: () => formatCompact(display()), pulse };
}

const { hudGap, hudMenuY, hudMargin, hudTile, hudColumns } = Theme.sizes;
const WIDTH = hudColumns * (hudTile.X + hudGap) - hudGap;
const ROW_HEIGHT = 88;
const REBIRTH_HEIGHT = 108;
const HEIGHT = ROW_HEIGHT * 2 + REBIRTH_HEIGHT + hudGap * 2;
const TOP = hudMenuY - HEIGHT - hudGap * 2;
const WHITE = Color3.fromRGB(255, 255, 255);
const PANEL = new ColorSequence(Color3.fromRGB(48, 54, 100), Color3.fromRGB(21, 24, 53));

function currencyRow(
	name: string,
	icon: string,
	order: number,
	stat: ReturnType<typeof useAnimatedStat>,
	gradient: ColorSequence,
	caption: string,
	detail?: GuiObject,
) {
	const height = name === "RebirthsRow" ? REBIRTH_HEIGHT : ROW_HEIGHT;
	const textY = height === REBIRTH_HEIGHT ? 53 : 58;
	return create("Frame")({
		Name: name,
		Size: UDim2.fromOffset(WIDTH, height),
		BackgroundTransparency: 1,
		LayoutOrder: order,
		[0]: create("Frame")({
			Name: "Plate",
			Position: UDim2.fromOffset(16, 0),
			Size: new UDim2(1, -16, 1, 0),
			BackgroundColor3: WHITE,
			BackgroundTransparency: 0.1,
			BorderSizePixel: 0,
			ZIndex: 0,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cornerIcon) }),
			[1]: create("UIGradient")({ Color: PANEL, Rotation: 90 }),
			[2]: create("UIStroke")({
				Color: WHITE,
				Thickness: Theme.sizes.stroke,
				[0]: create("UIGradient")({ Color: gradient, Rotation: 75 }),
			}),
		}),
		[1]: create("ImageLabel")({
			Name: "Icon",
			Size: UDim2.fromOffset(92, 92),
			Position: UDim2.fromScale(0, 0.5),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,
			Image: icon,
			ScaleType: Enum.ScaleType.Fit,
		}),
		[2]: create("TextLabel")({
			Name: "Caption",
			Position: UDim2.fromOffset(104, 5),
			Size: UDim2.fromOffset(132, 26),
			BackgroundTransparency: 1,
			Text: caption,
			TextSize: 22,
			FontFace: Theme.fonts.bold,
			TextColor3: WHITE,
			TextXAlignment: Enum.TextXAlignment.Left,
			[0]: create("UIGradient")({ Color: gradient, Rotation: 90 }),
		}),
		[3]: create("TextLabel")({
			Name: "Value",
			Position: UDim2.fromOffset(102, textY),
			AnchorPoint: new Vector2(0, 0.5),
			Size: UDim2.fromOffset(WIDTH - 139, 44),
			BackgroundTransparency: 1,
			Text: stat.text,
			TextScaled: true,
			FontFace: Theme.fonts.display,
			TextColor3: WHITE,
			TextXAlignment: Enum.TextXAlignment.Left,
			[0]: create("UITextSizeConstraint")({ MaxTextSize: 46 }),
			[1]: create("UIScale")({ Scale: stat.pulse }),
			[2]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: Theme.sizes.textStroke }),
		}),
		...(detail ? { 4: detail } : {}),
	});
}

/** Balances sit directly above the main menu grid. */
export function Currencies() {
	const petsOpen = UiStore.isOpen("pets");
	const rebirths = useAnimatedStat("Rebirths");
	const clicks = useAnimatedStat("Clicks");
	const gems = useAnimatedStat("Gems");

	// Средний прирост кликов за последние 5 секунд.
	const cps = source(0);
	const samples: { At: number; Gain: number }[] = [];
	let lastClicks = PlayerDataController.get<number>(["Clicks"]);
	const disconnectCps = PlayerDataController.onChanged.connect((data, action) => {
		if (action.Type === "Init") {
			lastClicks = data.Clicks;
			while (samples.size() > 0) samples.remove(0);
			cps(0);
			return;
		}
		if (action.Path[0] !== "Clicks" || !typeIs(action.Value, "number")) return;
		const nextValue = action.Value;
		const gain = lastClicks !== undefined ? nextValue - lastClicks : 0;
		lastClicks = nextValue;
		if (gain > 0) samples.push({ At: os.clock(), Gain: gain });
	});
	let cpsElapsed = 0;
	const stopCpsFrame = onFrame((deltaTime) => {
		cpsElapsed += deltaTime;
		if (cpsElapsed < 0.25) return;
		cpsElapsed %= 0.25;
		const now = os.clock();
		let gained = 0;
		while (samples.size() > 0 && now - samples[0].At > 5) samples.remove(0);
		for (const sample of samples) gained += sample.Gain;
		cps(gained / 5);
	});
	cleanup(() => {
		disconnectCps();
		stopCpsFrame();
	});

	const balance = PlayerDataStore.get<number>(["Clicks"]);
	const rebirthCount = PlayerDataStore.get<number>(["Rebirths"]);
	const progress = ProgressBar({
		fraction: () => (balance() ?? 0) / rebirthCost(rebirthCount() ?? 0),
		top: () => Color3.fromRGB(238, 195, 255),
		bottom: () => Color3.fromRGB(167, 107, 255),
		size: UDim2.fromOffset(WIDTH - 126, 14),
		position: UDim2.fromOffset(104, 83),
	});
	const rate = createRollingText(() => "+" + formatCompact(cps()) + "/s", {
		position: new UDim2(1, -14, 0, 19),
		anchorPoint: new Vector2(1, 0.5),
		textSize: 22,
		rollDuration: 0.32,
		font: Theme.fonts.display,
		color: Color3.fromRGB(190, 255, 205),
		strokeColor: Theme.colors.textOutline,
		strokeThickness: 1.5,
	});
	rate.Name = "PerSecond";
	const clicksRow = currencyRow("ClicksRow", Assets.baseCurrency, 1, clicks, CURRENCY_GRADIENTS.clicks, "Clicks", rate);
	const gemsRow = currencyRow("GemsRow", Assets.gem, 2, gems, Theme.gradients.gems, "Gems");
	const rebirthRow = currencyRow("RebirthsRow", Assets.rebirth, 3, rebirths, CURRENCY_GRADIENTS.rebirths, "Rebirths", progress);

	return create("Frame")({
		Name: "CurrenciesHud",
		Size: UDim2.fromOffset(WIDTH, HEIGHT),
		Visible: () => !petsOpen(),
		Position: new UDim2(0, hudMargin, 0.5, TOP),
		AnchorPoint: Vector2.zero,
		BackgroundTransparency: 1,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Vertical,
			HorizontalAlignment: Enum.HorizontalAlignment.Left,
			VerticalAlignment: Enum.VerticalAlignment.Top,
			Padding: new UDim(0, hudGap),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		[1]: rebirthRow,
		[2]: clicksRow,
		[3]: gemsRow,
	});
}

/** Экранные позиции счётчиков для всплывающих эффектов валюты. */
export const CURRENCIES_ANCHORS = {
	clicks: new UDim2(0, hudMargin + WIDTH, 0.5, TOP + ROW_HEIGHT / 2),
	gems: new UDim2(0, hudMargin + WIDTH, 0.5, TOP + ROW_HEIGHT * 1.5 + hudGap),
} as const;
