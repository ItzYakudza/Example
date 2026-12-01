import { create } from "@rbxts/vide";
import { PlayerData } from "shared/data/PlayerData";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { ACHIEVEMENTS, AchievementDef, readStat } from "shared/config/Achievements";
import { formatCompact } from "shared/utils/FormatNumber";
import { formatTime } from "shared/utils/FormatTime";

function formatValue(def: AchievementDef, value: number): string {
	if (def.Stat === "Playtime") return formatTime(value, { style: "units", trimLeadingZeros: true });
	return formatCompact(value);
}

function AchievementRow(def: AchievementDef, order: number, data: () => PlayerData | undefined) {
	const progressValue = () => {
		const current = data();
		return current !== undefined ? readStat(current, def.Stat) : 0;
	};
	const unlocked = () => data()?.Achievements[def.Id] === true;
	const fraction = () => (unlocked() ? 1 : math.clamp(progressValue() / def.Target, 0, 1));

	return create("Frame")({
		Name: def.Id,
		Size: new UDim2(1, -12, 0, 88),
		BackgroundColor3: () => (unlocked() ? Color3.fromRGB(30, 78, 52) : Color3.fromRGB(26, 29, 54)),
		BorderSizePixel: 0,
		LayoutOrder: order,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),

		[1]: create("TextLabel")({
			Name: "Name",
			Size: UDim2.fromOffset(420, 32),
			Position: UDim2.fromOffset(18, 8),
			BackgroundTransparency: 1,
			Text: def.Name,
			TextSize: 26,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextXAlignment: Enum.TextXAlignment.Left,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(20, 20, 30),
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
		[2]: create("TextLabel")({
			Name: "Description",
			Size: UDim2.fromOffset(420, 22),
			Position: UDim2.fromOffset(18, 40),
			BackgroundTransparency: 1,
			Text: def.Description,
			TextSize: 18,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(215, 220, 245),
			TextXAlignment: Enum.TextXAlignment.Left,
		}),

		// Прогресс
		[3]: create("Frame")({
			Name: "Progress",
			Size: UDim2.fromOffset(420, 18),
			Position: UDim2.fromOffset(18, 64),
			BackgroundColor3: Color3.fromRGB(18, 20, 40),
			BorderSizePixel: 0,

			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("Frame")({
				Name: "Fill",
				Size: () => UDim2.fromScale(fraction(), 1),
				BackgroundColor3: () => (unlocked() ? Color3.fromRGB(110, 235, 130) : Color3.fromRGB(255, 200, 60)),
				BorderSizePixel: 0,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),
			[2]: create("TextLabel")({
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: () =>
					unlocked()
						? "DONE"
						: `${formatValue(def, math.min(progressValue(), def.Target))} / ${formatValue(def, def.Target)}`,
				TextSize: 14,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),
				ZIndex: 2,

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(20, 20, 30),
					Thickness: 3,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
		}),

		// Награда
		[4]: create("ImageLabel")({
			Name: "GemIcon",
			Size: UDim2.fromOffset(40, 40),
			Position: new UDim2(1, -130, 0.5, 0),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,
			Image: Assets.gem,
			ScaleType: Enum.ScaleType.Fit,
		}),
		[5]: create("TextLabel")({
			Name: "Reward",
			Size: UDim2.fromOffset(80, 40),
			Position: new UDim2(1, -86, 0.5, 0),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,
			Text: `+${def.Gems}`,
			TextSize: 28,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(130, 240, 255),
			TextXAlignment: Enum.TextXAlignment.Left,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(0, 40, 70),
				Thickness: 4,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	});
}

/** Ачивки: список с прогрессом. Награда в гемах приходит с сервера автоматически, когда цель достигнута. */
export function AchievementsPanel() {
	// Закрытое окно не обновляется, открытое обновляется мгновенно
	const data = PlayerDataStore.dataWhen(UiStore.isOpen("achievements"));
	const rows: Record<number, Instance> = {
		[0]: create("UIListLayout")({
			Padding: new UDim(0, 10),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
	};
	let order = 1;
	for (const def of ACHIEVEMENTS) {
		rows[order] = AchievementRow(def, order, data);
		order++;
	}

	const total = ACHIEVEMENTS.size();
	const unlockedCount = () => {
		const unlocked = data()?.Achievements;
		if (unlocked === undefined) return 0;
		let count = 0;
		for (const def of ACHIEVEMENTS) {
			if (unlocked[def.Id] === true) count++;
		}
		return count;
	};

	return Window({
		name: "AchievementsPanel",
		title: "GOALS",
		size: UDim2.fromOffset(800, 600),
		visible: UiStore.isOpen("achievements"),
		onClose: () => UiStore.close(),
		children: [
			create("TextLabel")({
				Name: "Summary",
				Size: new UDim2(1, 0, 0, 36),
				LayoutOrder: 1,
				BackgroundTransparency: 1,
				Text: () => `Unlocked ${unlockedCount()} / ${total}`,
				TextSize: 28,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 220, 90),

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(40, 25, 0),
					Thickness: 4,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),

			create("ScrollingFrame")({
				Name: "List",
				Size: new UDim2(1, 0, 0, 452),
				LayoutOrder: 2,
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				ScrollBarThickness: 8,
				CanvasSize: UDim2.fromScale(0, 0),
				AutomaticCanvasSize: Enum.AutomaticSize.Y,
				ScrollingDirection: Enum.ScrollingDirection.Y,
				VerticalScrollBarInset: Enum.ScrollBarInset.Always,
				...rows,
			}),
		],
	});
}
