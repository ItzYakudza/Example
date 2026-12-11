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

function outlinedText(name: string, size: UDim2, position: UDim2, text: () => string, color: Color3, textSize: number, autoSizeX = false) {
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
		ZIndex: 10,
		[0]: create("UIStroke")({
			Color: Color3.fromRGB(8, 12, 24),
			Thickness: 6,
			LineJoinMode: Enum.LineJoinMode.Bevel,
		}),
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
		Size: UDim2.fromOffset(600, height),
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

	const rebirthRow = currencyRow("RebirthsRow", Assets.rebirth, 108, 1, [
		outlinedText("Value", UDim2.fromOffset(480, 60), UDim2.fromOffset(100, -4), rebirths, Color3.fromRGB(255, 255, 255), 52),
		outlinedText("Caption", UDim2.fromOffset(480, 38), UDim2.fromOffset(102, 54), () => "Rebirths", Color3.fromRGB(245, 245, 255), 28),
	]);
	const clicksTextGroup = create("Frame")({
		Name: "ClicksTextGroup",
		Size: UDim2.fromOffset(500, 88),
		Position: UDim2.fromOffset(100, 0),
		BackgroundTransparency: 1,
		ZIndex: 10,
		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			HorizontalAlignment: Enum.HorizontalAlignment.Left,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			Padding: new UDim(0, 12),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		[1]: outlinedText("Value", UDim2.fromOffset(0, 88), UDim2.fromOffset(0, 0), clicks, Color3.fromRGB(255, 218, 55), 56, true),
		[2]: outlinedText("PerSecond", UDim2.fromOffset(0, 88), UDim2.fromOffset(0, 0), () => "+" + formatCompact(cps()) + "/s", Color3.fromRGB(190, 255, 205), 32, true),
	});
	const clicksRow = currencyRow("ClicksRow", Assets.baseCurrency, 88, 2, [clicksTextGroup]);
	const gemsRow = currencyRow("GemsRow", Assets.gem, 88, 3, [
		outlinedText("Value", UDim2.fromOffset(480, 88), UDim2.fromOffset(100, 0), gems, Color3.fromRGB(75, 215, 255), 56),
	]);

	return create("Frame")({
		Name: "CurrencyHud",
		Size: UDim2.fromOffset(600, 316),
		Position: new UDim2(0, 36, 1, -36),
		AnchorPoint: new Vector2(0, 1),
		BackgroundTransparency: 1,
		ZIndex: 10,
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
export const TOP_BAR_ANCHORS = {
	clicks: new UDim2(0, 340, 1, -252),
	gems: new UDim2(0, 340, 1, -140),
} as const;
