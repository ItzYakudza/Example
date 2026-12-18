import { cleanup, create, effect, source } from "@rbxts/vide";
import { Connector } from "shared/Connector";
import { DailyController } from "client/controllers/DailyController";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { Effects } from "client/ui/effects/Effects";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { useClock } from "client/ui/utils/clock";
import { DAILY_REWARDS, DailyReward, dailyState } from "shared/config/Daily";
import { VIP_GEM_MULTIPLIER } from "shared/config/Monetization";
import { formatCompact } from "shared/utils/FormatNumber";
import { formatTime } from "shared/utils/FormatTime";

const CARD_WIDTH = 112;
const CARD_HEIGHT = 168;

function rewardLines(reward: DailyReward, bonus: number, vip: boolean): string {
	const lines: string[] = [];
	if (reward.Gems !== undefined) {
		const gems = math.floor(reward.Gems * bonus * (vip ? VIP_GEM_MULTIPLIER : 1));
		lines.push(`+${formatCompact(gems)} gems`);
	}
	if (reward.ClickBurst !== undefined) lines.push(`x${formatCompact(reward.ClickBurst)} clicks`);
	return lines.join("\n");
}

function DayCard(day: number, today: () => number, claimable: () => boolean, bonus: () => number, vip: () => boolean) {
	// done: день уже забран в этом цикле; today: следующий к сбору; future: ещё впереди
	const isDone = () => day < today();
	const isToday = () => day === today();
	const reward = DAILY_REWARDS[day];
	const jackpot = day === DAILY_REWARDS.size() - 1;

	return create("Frame")({
		Name: `Day${day + 1}`,
		LayoutOrder: day,
		BackgroundColor3: () =>
			isDone()
				? Color3.fromRGB(40, 110, 70)
				: isToday()
					? claimable()
						? Color3.fromRGB(255, 190, 60)
						: Color3.fromRGB(120, 100, 60)
					: jackpot
						? Color3.fromRGB(150, 70, 190)
						: Color3.fromRGB(60, 66, 120),
		BorderSizePixel: 0,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cardCorner) }),
		[1]: create("UIStroke")({
			Color: () => (isToday() && claimable() ? Color3.fromRGB(255, 245, 160) : Theme.colors.outline),
			Thickness: () => (isToday() && claimable() ? 5 : 4),
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		[2]: create("UIGradient")({
			Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(150, 150, 170)),
			Rotation: 90,
		}),

		[3]: create("TextLabel")({
			Size: new UDim2(1, 0, 0, 30),
			Position: UDim2.fromOffset(0, 8),
			BackgroundTransparency: 1,
			Text: jackpot ? "DAY 7!" : `DAY ${day + 1}`,
			TextSize: 22,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),

			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

		[4]: create("ImageLabel")({
			Size: UDim2.fromOffset(52, 52),
			Position: new UDim2(0.5, 0, 0, 44),
			AnchorPoint: new Vector2(0.5, 0),
			BackgroundTransparency: 1,
			Image: reward.Gems !== undefined ? Assets.gem : Assets.baseCurrency,
			ScaleType: Enum.ScaleType.Fit,
		}),

		[5]: create("TextLabel")({
			Size: new UDim2(1, -8, 0, 56),
			Position: new UDim2(0.5, 0, 0, 100),
			AnchorPoint: new Vector2(0.5, 0),
			BackgroundTransparency: 1,
			Text: () => rewardLines(reward, bonus(), vip()),
			TextSize: 18,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(255, 245, 210),

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(20, 20, 30),
				Thickness: 2,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

		// Галочка на забранных днях
		[6]: create("TextLabel")({
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 0.35,
			BackgroundColor3: Color3.fromRGB(20, 60, 40),
			Text: "CLAIMED",
			TextSize: 20,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(150, 255, 170),
			Visible: isDone,
			ZIndex: 2,

			[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.cardCorner) }),
		}),
	});
}

/** Ежедневные награды: 7 дней по кругу, стрик, бонус за пройденные недели. При входе открывается сам, если награда готова. */
export function DailyPanel() {
	const lifecycle = new Connector();
	cleanup(() => lifecycle.dispose());
	const open = UiStore.isOpen("daily");
	const streakSource = PlayerDataStore.getWhen<number>(open, ["DailyStreak"]);
	const lastSource = PlayerDataStore.getWhen<number>(open, ["LastDaily"]);
	const gamePasses = PlayerDataStore.getWhen<Record<string, { Owned?: boolean }>>(open, ["GamePasses"]);
	const ownsVip = () => gamePasses()?.VIP?.Owned === true;
	const clock = useClock(open);
	const busy = source(false);
	const status = source("");

	const state = () => dailyState(streakSource() ?? 0, lastSource() ?? 0, clock());
	const cycle = DAILY_REWARDS.size();

	// Сюрприз: при заходе открываем окно, если награда уже ждёт (один раз за сессию)
	const liveStreak = PlayerDataStore.get<number>(["DailyStreak"]);
	const liveLast = PlayerDataStore.get<number>(["LastDaily"]);
	const dailyUnlocked = PlayerDataStore.get<boolean>(["Unlocks", "Daily"]);
	let autoOpened = false;
	let autoOpenGeneration = 0;
	effect(() => {
		if (UiStore.active() !== undefined) autoOpenGeneration++;
	});
	effect(() => {
		if (autoOpened || !PlayerDataStore.isReady() || dailyUnlocked() !== true) return;
		const current = dailyState(liveStreak() ?? 0, liveLast() ?? 0, os.time());
		if (!current.Claimable) return;
		autoOpened = true;
		const generation = ++autoOpenGeneration;
		lifecycle.delay(1.5, () => {
			if (generation === autoOpenGeneration && UiStore.active() === undefined) UiStore.toggle("daily");
		});
	});

	const claim = () => {
		if (busy()) return;
		busy(true);
		lifecycle.spawn(() => {
			const day = state().Day;
			const result = DailyController.claim();
			status(result.Message);
			if (result.Success) {
				if (DAILY_REWARDS[day].Gems === undefined) {
					Effects.burst(Assets.baseCurrency, UDim2.fromScale(0.5, 0.5), 14);
				}
				if (day === cycle - 1) Effects.flash();
			}
			busy(false);
		});
	};

	const days = create("Frame")({
		Name: "Days",
		Size: new UDim2(1, 0, 0, CARD_HEIGHT),
		Position: UDim2.fromOffset(0, 0),
		BackgroundTransparency: 1,

		[0]: create("UIGridLayout")({
			CellSize: UDim2.fromOffset(CARD_WIDTH, CARD_HEIGHT),
			CellPadding: UDim2.fromOffset(11, 0),
			SortOrder: Enum.SortOrder.LayoutOrder,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
		}),
	});
	for (let day = 0; day < cycle; day++) {
		DayCard(
			day,
			() => state().Day,
			() => state().Claimable,
			() => state().Bonus,
			ownsVip,
		).Parent = days;
	}

	return Window({
		name: "DailyPanel",
		title: "DAILY REWARDS",
		size: UDim2.fromOffset(900, 460),
		visible: open,
		onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("daily"),
		children: [
			days,

			create("TextLabel")({
				Name: "Info",
				Size: new UDim2(1, 0, 0, 34),
				Position: UDim2.fromOffset(0, 180),
				BackgroundTransparency: 1,
				Text: () => {
					const s = state();
					const streak = `Streak: ${s.Streak} day${s.Streak === 1 ? "" : "s"}`;
					const bonus = s.Bonus > 1 ? `  |  Bonus x${string.format("%.2f", s.Bonus)}` : "";
					return `${streak}${bonus}`;
				},
				TextSize: 26,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 230, 140),

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(20, 20, 30),
					Thickness: 3,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),

			create("TextLabel")({
				Name: "Status",
				Size: new UDim2(1, 0, 0, 26),
				Position: UDim2.fromOffset(0, 226),
				BackgroundTransparency: 1,
				Text: () => {
					const s = state();
					if (status() !== "" && !s.Claimable) return status();
					return s.Claimable
						? "Your reward is ready!"
						: `Next reward in ${formatTime(s.WaitSeconds, { style: "units", trimLeadingZeros: true })}`;
				},
				TextSize: 22,
				FontFace: Theme.fonts.bold,
				TextColor3: Color3.fromRGB(215, 220, 245),
			}),

			SimButton({
				name: "ClaimButton",
				text: () => (state().Claimable ? "CLAIM" : "COME BACK LATER"),
				size: new UDim2(1, 0, 0, 72),
				position: UDim2.fromOffset(0, 264),
				anchorPoint: new Vector2(0, 0),
				color: () => (state().Claimable ? Color3.fromRGB(70, 200, 100) : Color3.fromRGB(90, 96, 140)),
				strokeColor: Color3.fromRGB(15, 16, 32),
				textSize: 36,
				disabled: () => busy() || !state().Claimable,
				onClick: claim,
			}),
		],
	});
}
