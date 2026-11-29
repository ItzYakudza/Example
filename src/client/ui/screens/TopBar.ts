import { cleanup, create, source, spring } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { CurrencyPill } from "client/ui/components/CurrencyPill";
import { Assets } from "client/ui/theme/Assets";
import { createCounter } from "client/ui/utils/animateNumber";
import { formatCompact } from "shared/utils/FormatNumber";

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

/** Верхняя панель: клики и гемы в одном месте и в одном стиле. */
export function TopBar() {
	const clicks = useAnimatedStat("Clicks");
	const gems = useAnimatedStat("Gems");

	return create("Frame")({
		Name: "TopBar",
		Size: UDim2.fromOffset(720, 84),
		Position: new UDim2(0.5, 0, 0, 24),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundTransparency: 1,

		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			Padding: new UDim(0, 20),
			SortOrder: Enum.SortOrder.LayoutOrder,
			VerticalAlignment: Enum.VerticalAlignment.Center,
		}),

		[1]: CurrencyPill({
			name: "Clicks",
			icon: Assets.clickButton,
			value: clicks.text,
			scale: clicks.pulse,
			width: 380,
			textColor: Color3.fromRGB(255, 232, 110),
			strokeColor: Color3.fromRGB(70, 35, 0),
			layoutOrder: 1,
		}),

		[2]: CurrencyPill({
			name: "Gems",
			icon: Assets.gem,
			value: gems.text,
			scale: gems.pulse,
			width: 320,
			textColor: Color3.fromRGB(130, 240, 255),
			strokeColor: Color3.fromRGB(0, 40, 70),
			layoutOrder: 2,
		}),
	});
}

/** Центры плашек относительно (0.5, 0): нужны эффектам, чтобы вылетать из нужного места. */
export const TOP_BAR_ANCHORS = {
	clicks: new UDim2(0.5, -170, 0, 66),
	gems: new UDim2(0.5, 200, 0, 66),
} as const;
