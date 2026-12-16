import { create } from "@rbxts/vide";
import { Window } from "client/ui/components/Window";
import { StatRow } from "client/ui/components/StatRow";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { BigNum } from "shared/utils/BigNum";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { formatCompact, formatGrouped } from "shared/utils/FormatNumber";
import { formatTime } from "shared/utils/FormatTime";

/** Статистика: плейтайм, реберты, клики, гемы, дата первого входа. */
export function StatsPanel() {
	const open = UiStore.isOpen("stats");
	const playtime = PlayerDataStore.getWhen<number>(open, ["Playtime"]);
	const rebirths = PlayerDataStore.getWhen<number>(open, ["Rebirths"]);
	const totalClicks = PlayerStateStore.get<string>("TotalClicks");
	const totalGems = PlayerStateStore.get<string>("TotalGems");
	const openedEggs = PlayerStateStore.get<number>("OpenedEggs");
	const crits = PlayerDataStore.getWhen<number>(open, ["CritCount"]);
	const spins = PlayerDataStore.getWhen<number>(open, ["SpinCount"]);
	const firstJoin = PlayerDataStore.getWhen<number>(open, ["FirstJoin"]);

	const rows: Record<number, Instance> = {
		[0]: create("UIListLayout")({
			Padding: new UDim(0, 10),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		[1]: StatRow({
			label: "Playtime",
			icon: Assets.clock,
			layoutOrder: 1,
			value: () => formatTime(playtime() ?? 0, { style: "units", trimLeadingZeros: true }),
		}),
		[2]: StatRow({
			label: "Rebirths",
			icon: Assets.rebirth,
			layoutOrder: 2,
			value: () => formatGrouped(rebirths() ?? 0),
		}),
		[3]: StatRow({
			label: "Total Clicks",
			icon: Assets.baseCurrency,
			layoutOrder: 3,
			value: () => formatCompact(BigNum.from(totalClicks() ?? "0")),
		}),
		[4]: StatRow({
			label: "Total Gems",
			icon: Assets.gem,
			layoutOrder: 4,
			value: () => formatCompact(BigNum.from(totalGems() ?? "0")),
		}),
		[5]: StatRow({
			label: "Opened Eggs",
			icon: Assets.eggOpener,
			layoutOrder: 5,
			value: () => formatGrouped(openedEggs() ?? 0),
		}),
		[6]: StatRow({
			label: "Crits",
			icon: Assets.crit,
			layoutOrder: 6,
			value: () => formatGrouped(crits() ?? 0),
		}),
		[11]: StatRow({
			label: "First join",
			icon: Assets.hearth,
			layoutOrder: 10,
			value: () => {
				const joined = firstJoin() ?? 0;
				if (joined <= 0) return "-";
				return DateTime.fromUnixTimestamp(joined).FormatLocalTime("DD.MM.YYYY", "en-us");
			},
		}),
	};

	return Window({
		name: "StatsPanel",
		title: "STATS",
		size: UDim2.fromOffset(800, 600),
		visible: UiStore.isOpen("stats"),
		onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("stats"),
		children: [
			create("ScrollingFrame")({
				Name: "List",
				Size: new UDim2(1, 0, 1, 0),
				Position: UDim2.fromOffset(0, 0),
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				ScrollBarThickness: 8,
				ScrollBarImageColor3: Color3.fromRGB(120, 130, 180),
				CanvasSize: UDim2.fromScale(0, 0),
				AutomaticCanvasSize: Enum.AutomaticSize.Y,
				ScrollingDirection: Enum.ScrollingDirection.Y,
				VerticalScrollBarInset: Enum.ScrollBarInset.Always,
				...rows,
			}),
		],
	});
}
