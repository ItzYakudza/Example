import { cleanup, create, source, spring } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { CounterDisplay } from "client/ui/components/CounterDisplay";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { createCounter } from "client/ui/utils/animateNumber";
import { formatCompact } from "shared/utils/FormatNumber";
import { UiStore } from "client/ui/stores/UiStore";

type StatKey = "Clicks" | "Gems";

/** Плавное изменение числа и короткий импульс при положительном приросте. */
function useAnimatedStat(key: StatKey) {
	const display = source(0);
	const counter = createCounter(0, (value) => display(value));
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
			pulseTarget(1.1);
			task.delay(0.08, () => pulseTarget(1));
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

/** Единая верхняя панель ресурсов. */
export function TopBar() {
	const clicks = useAnimatedStat("Clicks");
	const gems = useAnimatedStat("Gems");
	const upgradesOpen = UiStore.isOpen("upgrades");

	return create("Frame")({
		Name: "TopBar",
		Size: () => UDim2.fromOffset(upgradesOpen() ? 320 : 632, 108),
		Position: new UDim2(0.5, 0, 0, 12),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundColor3: Color3.fromRGB(24, 28, 43),
		BackgroundTransparency: 0.08,
		BorderSizePixel: 0,
		ZIndex: 5,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 24) }),
		[1]: create("UIStroke")({
			Color: Theme.colors.outline,
			Thickness: 3,
			Transparency: 0.12,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		[2]: create("UIGradient")({
			Color: new ColorSequence(Color3.fromRGB(43, 49, 72), Color3.fromRGB(23, 27, 42)),
			Rotation: 90,
		}),
		[3]: create("UIPadding")({
			PaddingLeft: new UDim(0, 12),
			PaddingRight: new UDim(0, 12),
			PaddingTop: new UDim(0, 11),
			PaddingBottom: new UDim(0, 11),
		}),
		[4]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			Padding: new UDim(0, 10),
			SortOrder: Enum.SortOrder.LayoutOrder,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
		}),
		[5]: CounterDisplay({
			name: "Clicks",
			caption: "CLICKS",
			icon: Assets.baseCurrency,
			value: clicks.text,
			scale: clicks.pulse,
			width: 294,
			gradient: new ColorSequence(Color3.fromRGB(255, 245, 150), Color3.fromRGB(255, 158, 35)),
			strokeColor: Color3.fromRGB(83, 43, 5),
			layoutOrder: 1,
			visible: () => !upgradesOpen(),
		}),
		[6]: CounterDisplay({
			name: "Gems",
			caption: "GEMS",
			icon: Assets.gem,
			value: gems.text,
			scale: gems.pulse,
			width: 294,
			gradient: new ColorSequence(Color3.fromRGB(195, 250, 255), Color3.fromRGB(50, 172, 240)),
			strokeColor: Color3.fromRGB(0, 48, 78),
			layoutOrder: 2,
		}),
	});
}

/** Центры карточек в координатах экрана — используются эффектами прироста ресурсов. */
export const TOP_BAR_ANCHORS = {
	clicks: new UDim2(0.5, -152, 0, 66),
	gems: new UDim2(0.5, 152, 0, 66),
} as const;
