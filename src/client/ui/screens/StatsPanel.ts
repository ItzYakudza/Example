import { Window } from "client/ui/components/Window";
import { StatRow } from "client/ui/components/StatRow";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { formatCompact } from "shared/utils/FormatNumber";
import { formatTime } from "shared/utils/FormatTime";

/** Статистика: плейтайм, реберты, клики, гемы, дата первого входа. */
export function StatsPanel() {
	const playtime = PlayerDataStore.get<number>(["Playtime"]);
	const rebirths = PlayerDataStore.get<number>(["Rebirths"]);
	const clicks = PlayerDataStore.get<number>(["Clicks"]);
	const gems = PlayerDataStore.get<number>(["Gems"]);
	const firstJoin = PlayerDataStore.get<number>(["FirstJoin"]);

	return Window({
		name: "StatsPanel",
		title: "Stats",
		size: UDim2.fromOffset(560, 470),
		visible: UiStore.isOpen("stats"),
		onClose: () => UiStore.close(),
		children: [
			StatRow({
				label: "Playtime",
				layoutOrder: 1,
				value: () => formatTime(playtime() ?? 0, { style: "units", trimLeadingZeros: true }),
			}),
			StatRow({
				label: "Rebirths",
				icon: Assets.rebirth,
				layoutOrder: 2,
				value: () => formatCompact(rebirths() ?? 0),
			}),
			StatRow({
				label: "Clicks",
				layoutOrder: 3,
				value: () => formatCompact(clicks() ?? 0),
			}),
			StatRow({
				label: "Gems",
				icon: Assets.gem,
				layoutOrder: 4,
				value: () => formatCompact(gems() ?? 0),
			}),
			StatRow({
				label: "First join",
				layoutOrder: 5,
				value: () => {
					const joined = firstJoin() ?? 0;
					if (joined <= 0) return "-";
					return DateTime.fromUnixTimestamp(joined).FormatLocalTime("DD.MM.YYYY", "en-us");
				},
			}),
		],
	});
}
