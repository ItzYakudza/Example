import { create, source, spring } from "@rbxts/vide";
import { RebirthController } from "client/controllers/RebirthController";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import {
	MAX_REBIRTHS,
	REBIRTH_OPTIONS,
	clickMultiplier,
	rebirthBatchCost,
	rebirthBatchGems,
} from "shared/config/Economy";
import { formatCompact } from "shared/utils/FormatNumber";

const CARD_WIDTH = 200;
const CARD_HEIGHT = 170;
const GAP = 14;

const COLOR_READY = Color3.fromRGB(70, 200, 100);
const COLOR_WAIT = Color3.fromRGB(72, 78, 138);
const COLOR_LOCKED = Color3.fromRGB(40, 42, 62);

function multiplierText(rebirths: number): string {
	return `x${string.format("%.1f", clickMultiplier(rebirths))}`;
}

/**
 * Карточка «x5 ребертов»: награда в гемах, цена и полоска прогресса.
 * Зелёная с золотой обводкой: хватает кликов. Серая: ещё нет. Тёмная: больше максимума.
 */
function RebirthCard(count: number, rebirths: () => number, clicks: () => number, gemLevel: () => number) {
	const cost = () => rebirthBatchCost(rebirths(), count);
	const locked = () => rebirths() + count > MAX_REBIRTHS;
	const affordable = () => !locked() && clicks() >= cost();
	const progress = () => (locked() ? 0 : math.clamp(clicks() / cost(), 0, 1));

	const target = source(1);
	const [scale] = spring(target, 0.1, 0.6);

	return create("Frame")({
		Name: `Rebirth${count}`,
		BackgroundTransparency: 1,
		LayoutOrder: count,

		[0]: create("UIScale")({ Scale: scale }),

		[1]: create("TextButton")({
			Name: "Card",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: () => (locked() ? COLOR_LOCKED : affordable() ? COLOR_READY : COLOR_WAIT),
			Text: "",
			AutoButtonColor: false,

			Activated: () => {
				if (affordable()) RebirthController.fireRebirth(count);
			},
			MouseEnter: () => target(locked() ? 1 : 1.06),
			MouseLeave: () => target(1),
			MouseButton1Down: () => target(locked() ? 1 : 0.93),
			MouseButton1Up: () => target(locked() ? 1 : 1.06),

			[0]: create("UICorner")({ CornerRadius: new UDim(0, 20) }),
			[1]: create("UIStroke")({
				Color: () => (affordable() ? Color3.fromRGB(255, 215, 80) : Color3.fromRGB(15, 16, 32)),
				Thickness: 5,
				// Кнопка: обводим рамку, а не текст
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			}),
			[2]: create("UIGradient")({
				Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(175, 175, 190)),
				Rotation: 90,
			}),

			// «x5» и подпись
			[3]: create("TextLabel")({
				Name: "Count",
				Size: new UDim2(1, 0, 0, 52),
				Position: UDim2.fromOffset(0, 8),
				BackgroundTransparency: 1,
				Text: `x${count}`,
				TextSize: 48,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(20, 20, 30),
					Thickness: 5,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
			[4]: create("TextLabel")({
				Name: "Caption",
				Size: new UDim2(1, 0, 0, 18),
				Position: UDim2.fromOffset(0, 58),
				BackgroundTransparency: 1,
				Text: count === 1 ? "REBIRTH" : "REBIRTHS",
				TextSize: 16,
				FontFace: Theme.fonts.bold,
				TextColor3: Color3.fromRGB(235, 238, 255),
			}),

			// Награда в гемах
			[5]: create("ImageLabel")({
				Name: "GemIcon",
				Size: UDim2.fromOffset(30, 30),
				Position: new UDim2(0.5, -62, 0, 82),
				BackgroundTransparency: 1,
				Image: Assets.gem,
				ScaleType: Enum.ScaleType.Fit,
			}),
			[6]: create("TextLabel")({
				Name: "Gems",
				Size: UDim2.fromOffset(110, 30),
				Position: new UDim2(0.5, -28, 0, 82),
				BackgroundTransparency: 1,
				Text: () => `+${formatCompact(rebirthBatchGems(rebirths(), count, gemLevel()))}`,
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

			// Цена: полоска «клики / нужно»
			[7]: create("Frame")({
				Name: "Cost",
				Size: new UDim2(1, -28, 0, 26),
				Position: new UDim2(0.5, 0, 0, 126),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundColor3: Color3.fromRGB(18, 20, 40),
				BorderSizePixel: 0,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("Frame")({
					Name: "Fill",
					Size: () => UDim2.fromScale(progress(), 1),
					BackgroundColor3: () => (affordable() ? Color3.fromRGB(110, 235, 130) : Color3.fromRGB(255, 200, 60)),
					BorderSizePixel: 0,

					[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				}),
				[2]: create("TextLabel")({
					Name: "Text",
					Size: UDim2.fromScale(1, 1),
					BackgroundTransparency: 1,
					Text: () => (locked() ? "MAX" : `${formatCompact(clicks())} / ${formatCompact(cost())}`),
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
		}),
	});
}

/** Окно ребертов: сетка кнопок x1, x2, x3, x5, x10, x25. Условия на сервере проверяются заново. */
export function RebirthPanel() {
	const clicksSource = PlayerDataStore.get<number>(["Clicks"]);
	const rebirthsSource = PlayerDataStore.get<number>(["Rebirths"]);

	const gemLevelSource = PlayerDataStore.get<number>(["Upgrades", "GemBoost"]);

	const clicks = () => clicksSource() ?? 0;
	const gemLevel = () => gemLevelSource() ?? 0;
	const rebirths = () => rebirthsSource() ?? 0;

	const cards: Record<number, Instance> = {
		[0]: create("UIGridLayout")({
			CellSize: UDim2.fromOffset(CARD_WIDTH, CARD_HEIGHT),
			CellPadding: UDim2.fromOffset(GAP, GAP),
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
	};
	let i = 1;
	for (const count of REBIRTH_OPTIONS) {
		cards[i] = RebirthCard(count, rebirths, clicks, gemLevel);
		i++;
	}

	const rows = math.ceil(REBIRTH_OPTIONS.size() / 3);
	const gridHeight = rows * CARD_HEIGHT + (rows - 1) * GAP;

	return Window({
		name: "RebirthPanel",
		title: "REBIRTH",
		size: UDim2.fromOffset(800, 600),
		visible: UiStore.isOpen("rebirth"),
		onClose: () => UiStore.close(),
		children: [
			// Сводка: сколько ребертов и какая сила клика
			create("TextLabel")({
				Name: "Summary",
				Size: new UDim2(1, 0, 0, 48),
				LayoutOrder: 1,
				BackgroundTransparency: 1,
				RichText: true,
				Text: () =>
					`Rebirths <font color="#ffdc5a">${formatCompact(rebirths())}</font>    Click power <font color="#78f0ff">${multiplierText(rebirths())}</font>`,
				TextSize: 32,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(20, 20, 30),
					Thickness: 4,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),

			// Сетка карточек
			create("Frame")({
				Name: "Cards",
				Size: new UDim2(1, 0, 0, gridHeight),
				LayoutOrder: 2,
				BackgroundTransparency: 1,
				...cards,
			}),

			// Подсказка
			create("TextLabel")({
				Name: "Hint",
				Size: new UDim2(1, 0, 0, 40),
				LayoutOrder: 3,
				BackgroundTransparency: 1,
				Text: "Rebirth resets your clicks to 0. Rebirths and gems stay forever.",
				TextSize: 20,
				TextWrapped: true,
				FontFace: Theme.fonts.bold,
				TextColor3: Color3.fromRGB(225, 228, 250),
			}),
		],
	});
}
