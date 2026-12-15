import { tween } from "client/ui/utils/tween";
import { cleanup, create, source } from "@rbxts/vide";
import { RunService } from "@rbxts/services";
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
		counter.destroy();
	});

	if (PlayerDataController.isReady()) {
		counter.set(PlayerDataController.get<number>([key]) ?? 0, true);
	}

	return { text: () => formatCompact(display()), pulse };
}

function outlinedText(
	name: string,
	size: UDim2,
	position: UDim2,
	text: () => string,
	color: Color3,
	textSize: number,
	autoSizeX = false,
	gradient?: ColorSequence,
	scale?: () => number,
	outline = true,
) {
	const children: Record<number, Instance> = {};
	let childIndex = 0;
	if (gradient !== undefined) {
		children[childIndex++] = create("UIGradient")({ Color: gradient, Rotation: 90 });
	}
	if (scale !== undefined) {
		children[childIndex++] = create("UIScale")({ Scale: scale });
	}
	if (outline) {
		children[childIndex] = create("UIStroke")({
			Color: Theme.colors.textOutline,
			Thickness: Theme.sizes.textStrokeStrong,
			LineJoinMode: Enum.LineJoinMode.Bevel,
		});
	}

	return create("TextLabel")({
		Name: name,
		Size: size,
		AutomaticSize: autoSizeX ? Enum.AutomaticSize.X : Enum.AutomaticSize.None,
		Position: position,
		BackgroundTransparency: 1,
		Text: text,
		LayoutOrder: name === "Value" ? 1 : name === "PerSecond" ? 2 : 0,
		TextSize: textSize,
		FontFace: Theme.fonts.display,
		TextColor3: color,
		TextXAlignment: Enum.TextXAlignment.Left,
		TextYAlignment: Enum.TextYAlignment.Center,
		Rotation: -1,
		...children,
	});
}
function currencyRow(name: string, icon: string, height: number, layoutOrder: number, children: Instance[]) {
	const kids: Record<number, Instance> = {
		[0]: create("ImageLabel")({
			Name: "Icon",
			Size: UDim2.fromOffset(80, 80),
			Position: UDim2.fromOffset(0, height / 2),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,
			Image: icon,
			ScaleType: Enum.ScaleType.Fit,
		}),
	};
	let index = 1;
	for (const child of children) {
		kids[index] = child;
		index++;
	}

	return create("Frame")({
		Name: name,
		Size: UDim2.fromOffset(600, height),
		BackgroundTransparency: 1,
		LayoutOrder: layoutOrder,
		...kids,
	});
}

/** Компактные счётчики валют в левом нижнем углу. */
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
	const cpsConnection = RunService.Heartbeat.Connect((deltaTime) => {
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
		cpsConnection.Disconnect();
	});

	const rebirthRow = currencyRow("RebirthsRow", Assets.rebirth, 108, 1, [
		outlinedText(
			"Value",
			UDim2.fromOffset(480, 60),
			UDim2.fromOffset(100, 4),
			rebirths.text,
			Color3.fromRGB(255, 255, 255),
			52,
			false,
			undefined,
			rebirths.pulse,
			true,
		),
		outlinedText(
			"Caption",
			UDim2.fromOffset(480, 38),
			UDim2.fromOffset(102, 54),
			() => "Rebirths",
			Color3.fromRGB(255, 255, 255),
			28,
			false,
			undefined,
			undefined,
			true,
		),
	]);
	const clicksTextGroup = create("Frame")({
		Name: "ClicksTextGroup",
		Size: UDim2.fromOffset(500, 88),
		Position: UDim2.fromOffset(100, 0),
		BackgroundTransparency: 1,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			HorizontalAlignment: Enum.HorizontalAlignment.Left,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			Padding: new UDim(0, 12),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		[1]: outlinedText("Value", UDim2.fromOffset(0, 88), UDim2.fromOffset(0, 0), clicks.text, Color3.fromRGB(255, 255, 255), 56, true, CURRENCY_GRADIENTS.clicks, clicks.pulse),
		[2]: (() => {
			const rollingRate = createRollingText(() => "+" + formatCompact(cps()) + "/s", {
				textSize: 32,
				rollDuration: 0.32,
				font: Theme.fonts.display,
				color: Color3.fromRGB(190, 255, 205),
				strokeColor: Theme.colors.textOutline,
				strokeThickness: 2.5,
				minCharacters: 5,
			});
			rollingRate.Name = "PerSecond";
			rollingRate.LayoutOrder = 2;
			rollingRate.ZIndex = 10;
			return rollingRate;
		})(),
	});
	const clicksRow = currencyRow("ClicksRow", Assets.baseCurrency, 88, 2, [clicksTextGroup]);
	const gemsRow = currencyRow("GemsRow", Assets.gem, 88, 3, [
		outlinedText("Value", UDim2.fromOffset(480, 88), UDim2.fromOffset(100, 0), gems.text, Color3.fromRGB(255, 255, 255), 56, false, Theme.gradients.gems, gems.pulse),
	]);

	return create("Frame")({
		Name: "CurrenciesHud",
		Size: UDim2.fromOffset(600, 316),
		Visible: () => !petsOpen(),
		Position: new UDim2(0, 36, 1, -36),
		AnchorPoint: new Vector2(0, 1),
		BackgroundTransparency: 1,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Vertical,
			HorizontalAlignment: Enum.HorizontalAlignment.Left,
			VerticalAlignment: Enum.VerticalAlignment.Top,
			Padding: new UDim(0, 16),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		[1]: rebirthRow,
		[2]: clicksRow,
		[3]: gemsRow,
	});
}

/** Экранные позиции счётчиков для всплывающих эффектов валюты. */
export const CURRENCIES_ANCHORS = {
	clicks: new UDim2(0, 376, 1, -184),
	gems: new UDim2(0, 376, 1, -80),
} as const;
