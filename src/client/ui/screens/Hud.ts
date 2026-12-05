import { create } from "@rbxts/vide";
import { IconButton } from "client/ui/components/IconButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { rebirthCost } from "shared/config/Economy";
import { UPGRADES, upgradeCost } from "shared/config/Upgrades";
import { dailyState } from "shared/config/Daily";
import { useClock } from "client/ui/utils/clock";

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
 * Кнопки меню: слева Rebirth, Stats и Upgrades, справа Achievements и Codes.
 * Бейдж «!» горит, когда можно сделать реберт или купить апгрейд.
 */
export function Hud() {
	const clicks = PlayerDataStore.get<number>(["Clicks"]);
	const rebirths = PlayerDataStore.get<number>(["Rebirths"]);
	const gems = PlayerDataStore.get<number>(["Gems"]);
	// Бейдж «!» зависит от всех апгрейдов сразу, но копировать таблицу незачем:
	// считаем признак «есть что купить» прямо в выборке
	const hasAffordableUpgrade = PlayerDataStore.pickFrom<boolean>(["Upgrades"], (data) => {
		for (const def of UPGRADES) {
			const level = data.Upgrades[def.Id] ?? 0;
			if (level < def.MaxLevel && data.Gems >= upgradeCost(def, level)) return true;
		}
		return false;
	});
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

	const canBuyUpgrade = () => hasAffordableUpgrade() === true;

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
				badge: canBuyUpgrade,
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
				name: "AchievementsButton",
				image: Assets.achievements,
				label: "Goals",
				layoutOrder: 1,
				onClick: () => UiStore.toggle("achievements"),
			}),
			IconButton({
				name: "SpinButton",
				image: Assets.dice,
				glyph: "SPIN",
				tint: Color3.fromRGB(235, 90, 170),
				label: "Spin",
				layoutOrder: 2,
				badge: freeSpinReady,
				onClick: () => UiStore.toggle("spin"),
			}),
			IconButton({
				name: "CodesButton",
				image: Assets.codes,
				label: "Codes",
				layoutOrder: 3,
				onClick: () => UiStore.toggle("codes"),
			}),
			IconButton({
				name: "DailyButton",
				image: Assets.calendar,
				label: "Daily",
				layoutOrder: 4,
				badge: dailyReady,
				onClick: () => UiStore.toggle("daily"),
			}),
			IconButton({
				name: "ResetDataButton",
				image: Assets.lock,
				label: "Reset",
				layoutOrder: 5,
				onClick: () => UiStore.toggle("resetdata"),
			}),
		]),
	});
}
