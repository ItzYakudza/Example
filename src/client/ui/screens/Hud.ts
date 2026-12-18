import { create } from "@rbxts/vide";
import { IconButton } from "client/ui/components/IconButton";
import { PetController } from "client/controllers/PetController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { rebirthCost } from "shared/config/Economy";
import { countAffordableUpgradeNodes } from "shared/config/UpgradeTree";
import { UpgradeProgress } from "shared/data/PlayerData";
import { dailyState } from "shared/config/Daily";
import { useClock } from "client/ui/utils/clock";
import { Players } from "@rbxts/services";
import { isPrivilegedUser } from "shared/config/Admins";
import { clickAreaPosition, CLICK_AREA_WIDTH, CLICK_BUTTON_LOWER_HALF_CENTER_OFFSET } from "client/ui/utils/ClickAreaPosition";
import type { QuestProgress } from "shared/data/PlayerData";
import { DAILY_QUESTS } from "shared/config/Quests";

function menuGrid(name: string, position: UDim2, anchor: Vector2, children: Instance[], columns: number) {
	const rows = math.ceil(children.size() / columns);
	const gap = Theme.sizes.hudGap;
	const tile = Theme.sizes.hudTile;
	const kids: Record<number, Instance> = {
		[0]: create("UIGridLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			FillDirectionMaxCells: columns,
			CellSize: UDim2.fromOffset(tile.X, tile.Y),
			CellPadding: UDim2.fromOffset(gap, gap),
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
		Size: UDim2.fromOffset(columns * (tile.X + gap) - gap, rows * (tile.Y + gap) - gap),
		Position: position,
		AnchorPoint: anchor,
		BackgroundTransparency: 1,
		...kids,
	});
}

/** Main actions below the balances, reward shortcuts on the opposite edge. */
export function Hud() {
	const clicks = PlayerDataStore.get<number>(["Clicks"]);
	const rebirths = PlayerDataStore.get<number>(["Rebirths"]);
	const gems = PlayerDataStore.get<number>(["Gems"]);
	const upgrades = PlayerDataStore.get<UpgradeProgress>(["Upgrades"]);
	const quests = PlayerDataStore.get<QuestProgress>(["Quests"]);
	const claimableQuestCount = () => {
		const progress = quests();
		if (!progress) return 0;
		let count = 0;
		for (const quest of DAILY_QUESTS) {
			if (progress[quest.Id] >= quest.Target && !progress.Claimed[quest.Id]) count++;
		}
		return count;
	};

	const nextFreeSpin = PlayerDataStore.get<number>(["NextFreeSpin"]);
	const dailyStreak = PlayerDataStore.get<number>(["DailyStreak"]);
	const lastDaily = PlayerDataStore.get<number>(["LastDaily"]);
	const clock = useClock();
	const dailyReady = () => PlayerDataStore.isReady() && dailyState(dailyStreak() ?? 0, lastDaily() ?? 0, clock()).Claimable;
	const freeSpinReady = () => PlayerDataStore.isReady() && clock() >= (nextFreeSpin() ?? 0);

	const canRebirth = () => {
		const done = rebirths() ?? 0;
		return (clicks() ?? 0) >= rebirthCost(done);
	};
	const availableUpgradeCount = () => countAffordableUpgradeNodes(upgrades() ?? {}, gems() ?? 0);
	const isAdmin = isPrivilegedUser(Players.LocalPlayer.UserId);
	const petsOpen = UiStore.isOpen("pets");

	return create("Frame")({
		Name: "Hud",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		Visible: () => !petsOpen(),

		[0]: menuGrid("LeftButtons", new UDim2(0, Theme.sizes.hudMargin, 0.5, Theme.sizes.hudMenuY), Vector2.zero, [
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
				badgeCount: availableUpgradeCount,
				onClick: () => UiStore.toggle("upgrades"),
			}),
			IconButton({
				name: "ShopButton",
				image: Assets.shop,
				label: "Shop",
				layoutOrder: 3,
				onClick: () => UiStore.toggle("shop"),
			}),
			IconButton({
				name: "QuestsButton",
				image: Assets.quests,
				label: "Quests",
				layoutOrder: 4,
				badgeCount: claimableQuestCount,
				onClick: () => UiStore.toggle("quests"),
			}),
			IconButton({
				name: "StatsButton",
				image: Assets.stats,
				label: "Stats",
				layoutOrder: 5,
				onClick: () => UiStore.toggle("stats"),
			}),
			IconButton({
				name: "SettingsButton",
				image: Assets.settings,
				label: "Settings",
				layoutOrder: 6,
				onClick: () => UiStore.toggle("settings"),
			}),
		], Theme.sizes.hudColumns),

		[1]: menuGrid("RightButtons", new UDim2(1, -Theme.sizes.hudMargin, 0.5, 0), new Vector2(1, 0.5), [
			IconButton({
				name: "SpinButton",
				image: Assets.dice,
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
			...(isAdmin
				? [
						IconButton({
							name: "AdminPanelButton",
							image: Assets.lock,
							label: "Admin Panel",
							layoutOrder: 5,
							onClick: () => UiStore.toggle("admin"),
						}),
					]
				: []),
		], 1),
		[2]: create("Frame")({
			Name: "PetsButtonPositioner",
			Size: UDim2.fromOffset(Theme.sizes.hudTile.X, Theme.sizes.hudTile.Y),
			Position: () => {
				const clickPosition = clickAreaPosition();
				return new UDim2(
					clickPosition.X.Scale,
					clickPosition.X.Offset - CLICK_AREA_WIDTH / 2 - Theme.sizes.hudTile.X / 2 - 24,
					clickPosition.Y.Scale,
					clickPosition.Y.Offset + CLICK_BUTTON_LOWER_HALF_CENTER_OFFSET + 10,
				);
			},
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			[0]: IconButton({
				name: "PetsButton",
				image: Assets.pets,
				label: "Pets",
				badgeCount: PetController.newPetCount,
				onClick: () => PetController.toggleInventory(),
			}),
		}),
	});
}
