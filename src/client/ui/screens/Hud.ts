import { create } from "@rbxts/vide";
import { IconButton } from "client/ui/components/IconButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { MAX_REBIRTHS, rebirthCost } from "shared/config/Economy";
import { UPGRADES, upgradeCost } from "shared/config/Upgrades";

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
		Size: UDim2.fromOffset(120, 440),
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
	const upgrades = PlayerDataStore.get<Record<string, number>>(["Upgrades"]);

	const canRebirth = () => {
		const done = rebirths() ?? 0;
		return done < MAX_REBIRTHS && (clicks() ?? 0) >= rebirthCost(done);
	};

	const canBuyUpgrade = () => {
		const balance = gems() ?? 0;
		const levels = upgrades();
		for (const def of UPGRADES) {
			const level = levels !== undefined ? (levels[def.Id] ?? 0) : 0;
			if (level < def.MaxLevel && balance >= upgradeCost(def, level)) return true;
		}
		return false;
	};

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
				glyph: "UP",
				tint: Color3.fromRGB(70, 200, 100),
				label: "Upgrades",
				layoutOrder: 2,
				badge: canBuyUpgrade,
				onClick: () => UiStore.toggle("upgrades"),
			}),
			IconButton({
				name: "StatsButton",
				image: Assets.stats,
				label: "Stats",
				layoutOrder: 3,
				onClick: () => UiStore.toggle("stats"),
			}),
		]),

		[1]: Column("RightButtons", new UDim2(1, -32, 0.5, 0), new Vector2(1, 0.5), [
			IconButton({
				name: "AchievementsButton",
				image: Assets.achievements,
				glyph: "GOALS",
				tint: Color3.fromRGB(255, 170, 50),
				label: "Goals",
				layoutOrder: 1,
				onClick: () => UiStore.toggle("achievements"),
			}),
			IconButton({
				name: "CodesButton",
				image: Assets.codes,
				glyph: "CODE",
				tint: Color3.fromRGB(170, 90, 230),
				label: "Codes",
				layoutOrder: 2,
				onClick: () => UiStore.toggle("codes"),
			}),
		]),
	});
}
