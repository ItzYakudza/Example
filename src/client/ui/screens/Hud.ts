import { create, source } from "@rbxts/vide";
import { IconButton } from "client/ui/components/IconButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { rebirthCost } from "shared/config/Economy";
import { countAffordableUpgradeNodes } from "shared/config/UpgradeTree";
import { UpgradeProgress } from "shared/data/PlayerData";
import { dailyState } from "shared/config/Daily";
import { useClock } from "client/ui/utils/clock";
import { Theme } from "client/ui/theme/Theme";
import { formatCompact } from "shared/utils/FormatNumber";

function Column(name: string, position: UDim2, anchor: Vector2, children: Instance[]) {
	const kids: Record<number, Instance> = {
		[0]: create("UIListLayout")({
			Padding: new UDim(0, 16),
			SortOrder: Enum.SortOrder.LayoutOrder,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
		}),
	};
	let i = 1;
	for (const child of children) {
		kids[i] = child;
		i++;
	}

	return create("Frame")({
		Name: name,
		Size: UDim2.fromOffset(120, 720),
		Position: position,
		AnchorPoint: anchor,
		BackgroundTransparency: 1,
		...kids,
	});
}

/**
 * Кнопки меню: слева Rebirth, Stats и Upgrades, справа Spin, Codes, Daily и Reset.
 * Бейдж «!» горит, когда можно сделать реберт или купить апгрейд.
 */
export function Hud() {
	const clicks = PlayerDataStore.get<number>(["Clicks"]);
	const cps = source(0);
	const cpsSamples: { At: number; Gain: number }[] = [];
	let lastCpsClicks: number | undefined;
	let cpsStartedAt = os.clock();

	task.spawn(() => {
		while (true) {
			task.wait(0.5);
			const now = os.clock();
			const current = clicks();

			if (current === undefined) continue;
			if (lastCpsClicks === undefined || current < lastCpsClicks) {
				lastCpsClicks = current;
				cpsStartedAt = now;
				while (cpsSamples.size() > 0) cpsSamples.remove(0);
				cps(0);
				continue;
			}

			cpsSamples.push({ At: now, Gain: current - lastCpsClicks });
			lastCpsClicks = current;

			let gained = 0;
			while (cpsSamples.size() > 0 && now - cpsSamples[0].At > 5) cpsSamples.remove(0);
			for (const sample of cpsSamples) gained += sample.Gain;

			const elapsed = math.min(5, now - cpsStartedAt);
			cps(elapsed > 0 ? gained / elapsed : 0);
		}
	});

	const rebirths = PlayerDataStore.get<number>(["Rebirths"]);
	const gems = PlayerDataStore.get<number>(["Gems"]);
	// Бейдж учитывает реальные условия покупки: уровень, зависимости, ребёрты и цену.
	const upgrades = PlayerDataStore.get<UpgradeProgress>(["Upgrades"]);

	const nextFreeSpin = PlayerDataStore.get<number>(["NextFreeSpin"]);
	const dailyStreak = PlayerDataStore.get<number>(["DailyStreak"]);
	const lastDaily = PlayerDataStore.get<number>(["LastDaily"]);
	const clock = useClock();
	const dailyReady = () => dailyState(dailyStreak() ?? 0, lastDaily() ?? 0, clock()).Claimable;
	const freeSpinReady = () => clock() >= (nextFreeSpin() ?? 0);

	const canRebirth = () => {
		const done = rebirths() ?? 0;
		return (clicks() ?? 0) >= rebirthCost(done);
	};

	const availableUpgradeCount = () => countAffordableUpgradeNodes(upgrades() ?? {}, gems() ?? 0);

	return create("Frame")({
		Name: "Hud",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		[0]: Column("LeftButtons", new UDim2(0, 32, 0.5, 0), new Vector2(0, 0.5), [
			IconButton({
				name: "RebirthButton",
				image: Assets.rebirth,
				label: "Rebirth",
				layoutOrder: 1,
				badge: canRebirth,
				onClick: () => UiStore.toggle("rebirth"),
			}),
			IconButton({
				name: "UpgradesButton",
				image: Assets.upgrades,
				label: "Upgrades",
				layoutOrder: 2,
				badgeText: () => {
					const count = availableUpgradeCount();
					return count > 0 ? (count > 999 ? "999+" : tostring(count)) : "";
				},
				onClick: () => UiStore.toggle("upgrades"),
			}),
			IconButton({
				name: "PetsButton",
				image: "",
				glyph: "PETS",
				tint: Color3.fromRGB(150, 100, 220),
				label: "Pets",
				layoutOrder: 3,
				onClick: () => UiStore.toggle("pets"),
			}),
			IconButton({
				name: "StatsButton",
				image: Assets.stats,
				label: "Stats",
				layoutOrder: 4,
				onClick: () => UiStore.toggle("stats"),
			}),
		]),

		[1]: Column("RightButtons", new UDim2(1, -32, 0.5, 0), new Vector2(1, 0.5), [
			IconButton({
				name: "SpinButton",
				image: Assets.dice,
				glyph: "SPIN",
				tint: Color3.fromRGB(235, 90, 170),
				label: "Spin",
				layoutOrder: 1,
				badge: freeSpinReady,
				onClick: () => UiStore.toggle("spin"),
			}),
			IconButton({
				name: "CodesButton",
				image: Assets.codes,
				label: "Codes",
				layoutOrder: 2,
				onClick: () => UiStore.toggle("codes"),
			}),
			IconButton({
				name: "DailyButton",
				image: Assets.calendar,
				label: "Daily",
				layoutOrder: 3,
				badge: dailyReady,
				onClick: () => UiStore.toggle("daily"),
			}),
			IconButton({
				name: "ResetDataButton",
				image: Assets.lock,
				label: "Reset",
				layoutOrder: 4,
				onClick: () => UiStore.toggle("resetdata"),
			}),
		]),

		[2]: create("TextLabel")({
			Name: "AverageCPS",
			Size: UDim2.fromOffset(260, 34),
			Position: new UDim2(0.5, 0, 1, -32),
			AnchorPoint: new Vector2(0.5, 1),
			BackgroundTransparency: 1,
			Text: () => `+${formatCompact(cps())}/s`,
			TextSize: 24,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 220, 115),
			TextXAlignment: Enum.TextXAlignment.Center,
			TextYAlignment: Enum.TextYAlignment.Center,
			ZIndex: 30,
			[0]: create("UIStroke")({
				Color: Color3.fromRGB(35, 25, 55),
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

	});
}
