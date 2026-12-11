import { cleanup, create, source, spring } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { CounterDisplay } from "client/ui/components/CounterDisplay";
import { Assets } from "client/ui/theme/Assets";
import { createCounter } from "client/ui/utils/animateNumber";
import { formatCompact } from "shared/utils/FormatNumber";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";

type StatKey = "Clicks" | "Gems";

/** Число с плавным догоняющим счётчиком и «пульсом» при приросте. */
function useAnimatedStat(key: StatKey) {
	const display = source(0);
	const counter = createCounter(0, (v) => display(v));

	const pulseTarget = source(1);
	const [pulse] = spring(pulseTarget, 0.14, 0.5);

	const disconnect = PlayerDataController.onChanged.connect((data, action) => {
		if (action.Type === "Init") {
			counter.set(data[key], true);
			return;
		}

		if (action.Path[0] !== key || !typeIs(action.Value, "number")) return;
		counter.set(action.Value);

		if (action.Delta !== undefined && action.Delta > 0) {
			pulseTarget(1.12);
			task.delay(0.06, () => pulseTarget(1));
		}
	});

	cleanup(() => {
		disconnect();
		counter.destroy();
	});

	if (PlayerDataController.isReady()) {
		counter.set(PlayerDataController.get<number>([key]) ?? 0, true);
	}

	return { text: () => formatCompact(display()), pulse };
}

/** Верхняя панель: клики и гемы в одном месте и в одном стиле (подпись, крупное число с градиентом). */
export function TopBar() {

	// CPS — средний прирост кликов за последние 5 секунд, обновляется плавно.
	const cps = source(0);
	const cpsSamples: { At: number; Gain: number }[] = [];
	const cpsWindow = 5;
	let lastClicks: number | undefined = PlayerDataController.get<number>(["Clicks"]);
	const disconnectCps = PlayerDataController.onChanged.connect((data, action) => {
		if (action.Type === "Init") {
			lastClicks = data.Clicks;
			while (cpsSamples.size() > 0) cpsSamples.remove(0);
			cps(0);
			return;
		}
		if (action.Path[0] !== "Clicks" || !typeIs(action.Value, "number")) return;
		const nextClicks = action.Value;
		const gain = lastClicks !== undefined ? nextClicks - lastClicks : 0;
		lastClicks = nextClicks;
		if (gain > 0) cpsSamples.push({ At: os.clock(), Gain: gain });
	});
	let cpsAlive = true;
	cleanup(() => {
		cpsAlive = false;
		disconnectCps();
	});
	task.spawn(() => {
		while (cpsAlive) {
			task.wait(0.1);
			const now = os.clock();
			let gained = 0;
			while (cpsSamples.size() > 0 && now - cpsSamples[0].At > cpsWindow) cpsSamples.remove(0);
			for (const sample of cpsSamples) gained += sample.Gain;
			cps(gained / cpsWindow);
		}
	});

	const clickUnlocked = PlayerDataStore.get<boolean>(["Unlocks", "Click"]);
	const clicks = useAnimatedStat("Clicks");
	const gems = useAnimatedStat("Gems");
	return create("Frame")({
		Name: "TopBar",
		Visible: () => clickUnlocked() === true && !UiStore.isOpen("upgrades")(),
		Size: () => UiStore.isOpen("upgrades")() ? UDim2.fromOffset(340, 150) : UDim2.fromOffset(760, 150),
		Position: new UDim2(0.5, 0, 0, 16),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundTransparency: 1,

		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			Padding: new UDim(0, 20),
			SortOrder: Enum.SortOrder.LayoutOrder,
			VerticalAlignment: Enum.VerticalAlignment.Center,
		}),

		[1]: CounterDisplay({
			name: "Clicks",
			caption: "CLICKS",
			icon: Assets.baseCurrency,
			value: clicks.text,
			scale: clicks.pulse,
			width: 400,
			gradient: new ColorSequence(Color3.fromRGB(255, 245, 130), Color3.fromRGB(255, 160, 30)),
			strokeColor: Color3.fromRGB(70, 35, 0),
			layoutOrder: 1,
			visible: () => !UiStore.isOpen("upgrades")(),
			footerText: () => `+${formatCompact(cps())}/s`,
			footerPosition: UDim2.fromOffset(88, 112),
		}),

		[2]: CounterDisplay({
			name: "Gems",
			caption: "GEMS",
			icon: Assets.gem,
			value: gems.text,
			scale: gems.pulse,
			width: 340,
			gradient: new ColorSequence(Color3.fromRGB(190, 250, 255), Color3.fromRGB(40, 170, 240)),
			strokeColor: Color3.fromRGB(0, 40, 75),
			layoutOrder: 2,
		}),
	});
}

/** Центры счётчиков в координатах экрана: нужны эффектам, чтобы вылетать из нужного места. */
export const TOP_BAR_ANCHORS = {
	clicks: new UDim2(0.5, -180, 0, 76),
	gems: new UDim2(0.5, 210, 0, 76),
} as const;
