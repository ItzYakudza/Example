import { cleanup, create, source } from "@rbxts/vide";
import { IconButton } from "client/ui/components/IconButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { rebirthCost } from "shared/config/Economy";
import { countAffordableUpgradeNodes } from "shared/config/UpgradeTree";
import { UpgradeProgress } from "shared/data/PlayerData";
import { dailyState } from "shared/config/Daily";
import { useClock } from "client/ui/utils/clock";
import { Players } from "@rbxts/services";
import { FeatureId } from "shared/data/PlayerData";
import { Theme } from "client/ui/theme/Theme";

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
 * Кнопки меню: слева Rebirth, Stats и Upgrades, справа Spin, Codes, Daily и Admin Panel.
 * Бейдж «!» горит, когда можно сделать реберт или купить апгрейд.
 */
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
		const done = rebirths() ?? 0;
		return (clicks() ?? 0) >= rebirthCost(done);
	};

	const availableUpgradeCount = () => countAffordableUpgradeNodes(upgrades() ?? {}, gems() ?? 0, undefined, unlocks() ?? {});
	const unlocks = PlayerDataStore.get<Partial<Record<FeatureId, boolean>>>(["Unlocks"]);
	const featureVisible = (id: FeatureId) => () => unlocks()?.[id] === true;
	const isAdmin = Players.LocalPlayer.UserId === 3057186705 || Players.LocalPlayer.UserId === 2578040827;


	return create("Frame")({
		Name: "Hud",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		[0]: Column("LeftButtons", new UDim2(0, 32, 0.5, 0), new Vector2(0, 0.5), [
			IconButton({
				name: "RebirthButton",
				visible: featureVisible("Rebirth"),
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
				visible: featureVisible("Shop"),
				image: "",
				glyph: "SHOP",
				tint: Color3.fromRGB(65, 190, 220),
				label: "Shop",
				layoutOrder: 3,
				onClick: () => UiStore.toggle("shop"),
			}),
			IconButton({
				name: "PetsButton",
				visible: featureVisible("Pets"),
				image: "",
				glyph: "PETS",
				tint: Color3.fromRGB(150, 100, 220),
				label: "Pets",
				layoutOrder: 4,
				onClick: () => UiStore.toggle("pets"),
			}),
			IconButton({
				name: "StatsButton",
				visible: featureVisible("Stats"),
				image: Assets.stats,
				label: "Stats",
				layoutOrder: 5,
				onClick: () => UiStore.toggle("stats"),
			}),
		]),

		[1]: Column("RightButtons", new UDim2(1, -32, 0.5, 0), new Vector2(1, 0.5), [
			IconButton({
				name: "SpinButton",
				visible: featureVisible("Spin"),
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
				visible: featureVisible("Codes"),
				image: Assets.codes,
				label: "Codes",
				layoutOrder: 2,
				onClick: () => UiStore.toggle("codes"),
			}),
			IconButton({
				name: "DailyButton",
				visible: featureVisible("Daily"),
				image: Assets.calendar,
				label: "Daily",
				layoutOrder: 3,
				badge: dailyReady,
				onClick: () => UiStore.toggle("daily"),
			}),
			...(isAdmin ? [
				IconButton({
					name: "AdminPanelButton",
					visible: featureVisible("Click"),
					image: Assets.lock,
					label: "Admin Panel",
					layoutOrder: 4,
					onClick: () => UiStore.toggle("admin"),
				}),
			] : []),
		]),
	});
}
