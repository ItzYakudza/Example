import { cleanup, create, source } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { createCounter } from "client/ui/utils/animateNumber";
import { formatCompact } from "shared/utils/FormatNumber";

type StatKey = "Rebirths" | "Clicks" | "Gems";

/** Плавно догоняющий счётчик, синхронизированный с PlayerData. */
function useAnimatedStat(key: StatKey) {
	const display = source(0);
	const counter = createCounter(0, (value) => display(value));

	const disconnect = PlayerDataController.onChanged.connect((data, action) => {
		if (action.Type === "Init") {
			counter.set(data[key], true);
			return;
		}
		if (action.Path[0] === key && typeIs(action.Value, "number")) {
			counter.set(action.Value);
		}
	});

	cleanup(() => {
		disconnect();
		counter.destroy();
	});

	if (PlayerDataController.isReady()) {
		counter.set(PlayerDataController.get<number>([key]) ?? 0, true);
	}

	return () => formatCompact(display());
}

function outlinedText(name: string, size: UDim2, position: UDim2, text: () => string, color: Color3, textSize: number) {
	return create("TextLabel")({
		Name: name,
		Size: size,
		Position: position,
		BackgroundTransparency: 1,
		Text: text,
		TextSize: textSize,
		FontFace: Theme.fonts.display,
		TextColor3: color,
		TextXAlignment: Enum.TextXAlignment.Left,
		TextYAlignment: Enum.TextYAlignment.Center,
		Rotation: -1,
		ZIndex: 10,
		[0]: create("UIStroke")({
			Color: Color3.fromRGB(8, 12, 24),
			Thickness: 3,
			LineJoinMode: Enum.LineJoinMode.Bevel,
		}),
	});
}

function currencyRow(name: string, icon: string, height: number, layoutOrder: number, children: Instance[]) {
	const kids: Record<number, Instance> = {
		[0]: create("ImageLabel")({
			Name: "Icon",
			Size: UDim2.fromOffset(40, 40),
			Position: UDim2.fromOffset(0, height / 2),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,
			Image: icon,
			ScaleType: Enum.ScaleType.Fit,
			ZIndex: 10,
		}),
	};
	let index = 1;
	for (const child of children) {
		kids[index] = child;
		index++;
	}

	return create("Frame")({
		Name: name,
		Size: UDim2.fromOffset(300, height),
		BackgroundTransparency: 1,
		LayoutOrder: layoutOrder,
		ZIndex: 10,
		...kids,
	});
}

/** Компактные счётчики валют в левом нижнем углу. */
export function TopBar() {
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
	let alive = true;
	cleanup(() => {
		alive = false;
		disconnectCps();
	});
	task.spawn(() => {
		while (alive) {
			task.wait(0.1);
			const now = os.clock();
			let gained = 0;
			while (samples.size() > 0 && now - samples[0].At > 5) samples.remove(0);
			for (const sample of samples) gained += sample.Gain;
			cps(gained / 5);
		}
	});

	const rebirthRow = currencyRow("RebirthsRow", Assets.rebirth, 54, 1, [
		outlinedText("Value", UDim2.fromOffset(240, 30), UDim2.fromOffset(50, -2), rebirths, Color3.fromRGB(255, 255, 255), 26),
		outlinedText("Caption", UDim2.fromOffset(240, 19), UDim2.fromOffset(51, 27), () => "Rebirths", Color3.fromRGB(245, 245, 255), 14),
	]);
	const clicksRow = currencyRow("ClicksRow", Assets.baseCurrency, 44, 2, [
		outlinedText("Value", UDim2.fromOffset(145, 44), UDim2.fromOffset(50, 0), clicks, Color3.fromRGB(255, 218, 55), 28),
		outlinedText("PerSecond", UDim2.fromOffset(100, 44), UDim2.fromOffset(196, 0), () => "+" + formatCompact(cps()) + "/s", Color3.fromRGB(190, 255, 205), 16),
	]);
	const gemsRow = currencyRow("GemsRow", Assets.gem, 44, 3, [
		outlinedText("Value", UDim2.fromOffset(240, 44), UDim2.fromOffset(50, 0), gems, Color3.fromRGB(75, 215, 255), 28),
	]);

	return create("Frame")({
		Name: "CurrencyHud",
		Size: UDim2.fromOffset(300, 158),
		Position: new UDim2(0, 18, 1, -18),
		AnchorPoint: new Vector2(0, 1),
		BackgroundTransparency: 1,
		ZIndex: 10,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Vertical,
			HorizontalAlignment: Enum.HorizontalAlignment.Left,
			VerticalAlignment: Enum.VerticalAlignment.Top,
			Padding: new UDim(0, 8),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		[1]: rebirthRow,
		[2]: clicksRow,
		[3]: gemsRow,
	});
}

/** Экранные позиции счётчиков для всплывающих эффектов валюты. */
export const TOP_BAR_ANCHORS = {
	clicks: new UDim2(0, 170, 1, -126),
	gems: new UDim2(0, 170, 1, -70),
} as const;
