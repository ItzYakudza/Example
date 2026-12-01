import { create } from "@rbxts/vide";
import { UpgradeController } from "client/controllers/UpgradeController";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { UPGRADES, UpgradeDef, upgradeCost } from "shared/config/Upgrades";
import { formatCompact } from "shared/utils/FormatNumber";

/** Строка апгрейда: название, эффект сейчас и после покупки, полоска уровней и кнопка покупки. */
function UpgradeRow(def: UpgradeDef, order: number, open: () => boolean) {
	const levels = PlayerDataStore.getWhen<Record<string, number>>(open, ["Upgrades"]);
	const gems = PlayerDataStore.getWhen<number>(open, ["Gems"]);

	const level = () => {
		const all = levels();
		return all !== undefined ? (all[def.Id] ?? 0) : 0;
	};
	const maxed = () => level() >= def.MaxLevel;
	const cost = () => upgradeCost(def, level());
	const canBuy = () => !maxed() && (gems() ?? 0) >= cost();

	return create("Frame")({
		Name: def.Id,
		Size: new UDim2(1, -12, 0, 124),
		BackgroundColor3: Color3.fromRGB(26, 29, 54),
		BorderSizePixel: 0,
		LayoutOrder: order,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),

		[1]: create("TextLabel")({
			Name: "Name",
			Size: UDim2.fromOffset(440, 36),
			Position: UDim2.fromOffset(20, 10),
			BackgroundTransparency: 1,
			Text: def.Name,
			TextSize: 30,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextXAlignment: Enum.TextXAlignment.Left,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(20, 20, 30),
				Thickness: 4,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

		// Что даёт сейчас, и что будет после покупки
		[2]: create("TextLabel")({
			Name: "Effect",
			Size: UDim2.fromOffset(440, 26),
			Position: UDim2.fromOffset(20, 48),
			BackgroundTransparency: 1,
			Text: () =>
				maxed() ? def.Describe(level()) : `${def.Describe(level())}  >  ${def.Describe(level() + 1)}`,
			TextSize: 20,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(215, 220, 245),
			TextXAlignment: Enum.TextXAlignment.Left,
		}),

		// Полоска уровней
		[3]: create("Frame")({
			Name: "Levels",
			Size: UDim2.fromOffset(440, 24),
			Position: UDim2.fromOffset(20, 84),
			BackgroundColor3: Color3.fromRGB(18, 20, 40),
			BorderSizePixel: 0,

			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("Frame")({
				Name: "Fill",
				Size: () => UDim2.fromScale(math.clamp(level() / def.MaxLevel, 0, 1), 1),
				BackgroundColor3: Color3.fromRGB(110, 235, 130),
				BorderSizePixel: 0,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),
			[2]: create("TextLabel")({
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: () => `Lv ${level()} / ${def.MaxLevel}`,
				TextSize: 16,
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

		// Покупка: цена с иконкой гема
		[4]: create("ImageLabel")({
			Name: "GemIcon",
			Size: UDim2.fromOffset(34, 34),
			Position: new UDim2(1, -214, 0, 12),
			BackgroundTransparency: 1,
			Image: Assets.gem,
			ScaleType: Enum.ScaleType.Fit,
			Visible: () => !maxed(),
		}),
		[5]: create("TextLabel")({
			Name: "Cost",
			Size: UDim2.fromOffset(150, 34),
			Position: new UDim2(1, -176, 0, 12),
			BackgroundTransparency: 1,
			Text: () => (maxed() ? "" : formatCompact(cost())),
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
		[6]: SimButton({
			name: "Buy",
			text: () => (maxed() ? "MAX" : "BUY"),
			size: UDim2.fromOffset(200, 56),
			position: new UDim2(1, -20, 1, -16),
			anchorPoint: new Vector2(1, 1),
			disabled: () => !canBuy(),
			textSize: 28,
			onClick: () => UpgradeController.buy(def.Id),
		}),
	});
}

/** Апгрейды за гемы: Click Power, Auto Clicker, Gem Boost. */
export function UpgradesPanel() {
	const open = UiStore.isOpen("upgrades");
	const rows: Record<number, Instance> = {
		[0]: create("UIListLayout")({
			Padding: new UDim(0, 10),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
	};
	let order = 1;
	for (const def of UPGRADES) {
		rows[order] = UpgradeRow(def, order, open);
		order++;
	}

	return Window({
		name: "UpgradesPanel",
		title: "UPGRADES",
		size: UDim2.fromOffset(800, 600),
		visible: UiStore.isOpen("upgrades"),
		onClose: () => UiStore.close(),
		children: [
			create("ScrollingFrame")({
				Name: "List",
				Size: new UDim2(1, 0, 1, 0),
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