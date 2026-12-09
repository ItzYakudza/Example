import { cleanup, create, source } from "@rbxts/vide";
import { Players } from "@rbxts/services";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { IconButton } from "client/ui/components/IconButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { rebirthCost } from "shared/config/Economy";
import { countAffordableUpgradeNodes } from "shared/config/UpgradeTree";
import { UpgradeProgress } from "shared/data/PlayerData";
import { dailyState } from "shared/config/Daily";
import { useClock } from "client/ui/utils/clock";
import { formatCompact } from "shared/utils/FormatNumber";

function Column(name: string, position: UDim2, anchor: Vector2, children: Instance[]) {
	const kids: Record<number, Instance> = {
		[0]: create("UIListLayout")({
			Padding: new UDim(0, 10),
			SortOrder: Enum.SortOrder.LayoutOrder,
			VerticalAlignment: Enum.VerticalAlignment.Center,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
		}),
	};
	let index = 1;
	for (const child of children) {
		kids[index] = child;
		index++;
	}

	return create("Frame")({
		Name: name,
		Size: UDim2.fromOffset(112, 640),
		Position: position,
		AnchorPoint: anchor,
		BackgroundTransparency: 1,
		...kids,
	});
}

/** Боковая навигация и индикатор CPS — единый HUD вокруг игровой зоны. */
export function Hud() {
	const clicks = PlayerDataStore.get<number>(["Clicks"]);
	const rebirths = PlayerDataStore.get<number>(["Rebirths"]);
	const gems = PlayerDataStore.get<number>(["Gems"]);
	const upgrades = PlayerDataStore.get<UpgradeProgress>(["Upgrades"]);

	const nextFreeSpin = PlayerDataStore.get<number>(["NextFreeSpin"]);
	const dailyStreak = PlayerDataStore.get<number>(["DailyStreak"]);
	const lastDaily = PlayerDataStore.get<number>(["LastDaily"]);
	const clock = useClock();
	const dailyReady = () => dailyState(dailyStreak() ?? 0, lastDaily() ?? 0, clock()).Claimable;
	const freeSpinReady = () => clock() >= (nextFreeSpin() ?? 0);

	const canRebirth = () => {
		const completed = rebirths() ?? 0;
		return (clicks() ?? 0) >= rebirthCost(completed);
	};

	const availableUpgradeCount = () => countAffordableUpgradeNodes(upgrades() ?? {}, gems() ?? 0);
	const isAdmin = Players.LocalPlayer.UserId === 3057186705 || Players.LocalPlayer.UserId === 2578040827;

	// CPS остаётся отдельным HUD-индикатором: считаем только положительный прирост
	// серверного значения Clicks, не смешивая его с ресурсной карточкой.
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

			while (cpsSamples.size() > 0 && now - cpsSamples[0].At > cpsWindow) {
				cpsSamples.remove(0);
			}
			for (const sample of cpsSamples) gained += sample.Gain;
			cps(gained / cpsWindow);
		}
	});

	const cpsIndicator = create("Frame")({
		Name: "ClicksPerSecond",
		Size: UDim2.fromOffset(184, 50),
		Position: new UDim2(0.5, 0, 1, -18),
		AnchorPoint: new Vector2(0.5, 1),
		BackgroundColor3: Color3.fromRGB(27, 32, 49),
		BackgroundTransparency: 0.08,
		BorderSizePixel: 0,
		ZIndex: 4,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(73, 86, 112),
			Thickness: 2,
			Transparency: 0.18,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		[2]: create("TextLabel")({
			Name: "Icon",
			Size: UDim2.fromOffset(32, 36),
			Position: UDim2.fromOffset(10, 7),
			BackgroundTransparency: 1,
			Text: "⚡",
			TextSize: 25,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 218, 100),
			ZIndex: 5,
		}),
		[3]: create("TextLabel")({
			Name: "Caption",
			Size: new UDim2(1, -52, 0, 16),
			Position: UDim2.fromOffset(48, 5),
			BackgroundTransparency: 1,
			Text: "CLICKS / SEC",
			TextSize: 12,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(157, 171, 198),
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 5,
		}),
		[4]: create("TextLabel")({
			Name: "Value",
			Size: new UDim2(1, -52, 0, 27),
			Position: UDim2.fromOffset(48, 20),
			BackgroundTransparency: 1,
			Text: () => string.format("%.1f", cps()),
			TextSize: 23,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 5,
		}),
	});

	return create("Frame")({
		Name: "Hud",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		[0]: Column("LeftButtons", new UDim2(0, 24, 0.5, 0), new Vector2(0, 0.5), [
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
				name: "ShopButton",
				image: "",
				glyph: "SHOP",
				tint: Color3.fromRGB(65, 190, 220),
				label: "Shop",
				layoutOrder: 3,
				onClick: () => UiStore.toggle("shop"),
			}),
			IconButton({
				name: "PetsButton",
				image: "",
				glyph: "PETS",
				tint: Color3.fromRGB(150, 100, 220),
				label: "Pets",
				layoutOrder: 4,
				onClick: () => UiStore.toggle("pets"),
			}),
			IconButton({
				name: "StatsButton",
				image: Assets.stats,
				label: "Stats",
				layoutOrder: 5,
				onClick: () => UiStore.toggle("stats"),
			}),
		]),

		[1]: Column("RightButtons", new UDim2(1, -24, 0.5, 0), new Vector2(1, 0.5), [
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
			...(isAdmin ? [
				IconButton({
					name: "AdminPanelButton",
					image: Assets.lock,
					label: "Admin Panel",
					layoutOrder: 4,
					onClick: () => UiStore.toggle("admin"),
				}),
			] : []),
		]),
		[2]: cpsIndicator,
	});
}
