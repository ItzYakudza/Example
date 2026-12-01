import { create, source, spring } from "@rbxts/vide";
import { RebirthController } from "client/controllers/RebirthController";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import {
	REBIRTH_OPTIONS,
	clickMultiplier,
	rebirthBatchCost,
	rebirthBatchGems,
} from "shared/config/Economy";
import { rebirthSlots } from "shared/config/Upgrades";
import { formatCompact } from "shared/utils/FormatNumber";

const CARD_WIDTH = 220;
const CARD_HEIGHT = 170;
const GAP = 20;

const COLOR_READY = Color3.fromRGB(70, 200, 100);
const COLOR_WAIT = Color3.fromRGB(72, 78, 138);

function multiplierText(rebirths: number): string {
	return `x${formatCompact(clickMultiplier(rebirths))}`;
}

function RebirthCard(
	count: number,
	order: number,
	rebirths: () => number,
	clicks: () => number,
	gemLevel: () => number,
	slots: () => number,
) {
	const cost = () => rebirthBatchCost(rebirths(), count);
	const affordable = () => clicks() >= cost();
	const progress = () => math.clamp(clicks() / cost(), 0, 1);

	const target = source(1);
	const [scale] = spring(target, 0.1, 0.6);

	return create("Frame")({
		Name: `Rebirth${count}`,
		BackgroundTransparency: 1,
		Visible: () => order - 2 < slots(),
		LayoutOrder: order,

		[0]: create("UIScale")({ Scale: scale }),

		[1]: create("TextButton")({
			Name: "Card",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: () => (affordable() ? COLOR_READY : COLOR_WAIT),
			Text: "",
			AutoButtonColor: false,

			Activated: () => {
				if (affordable()) RebirthController.fireRebirth(count);
			},
			MouseEnter: () => target(1.06),
			MouseLeave: () => target(1),
			MouseButton1Down: () => target(0.93),
			MouseButton1Up: () => target(1.06),

			[0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
			[1]: create("UIStroke")({
				Color: () => Color3.fromRGB(15, 16, 32),
				Thickness: 4,
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			}),
			[2]: create("UIGradient")({
				Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(175, 175, 190)),
				Rotation: 90,
			}),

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
					Thickness: 4,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
			[4]: create("TextLabel")({
				Name: "Caption",
				Size: new UDim2(1, 0, 0, 18),
				Position: UDim2.fromOffset(0, 58),
				BackgroundTransparency: 1,
				Text: count === 1 ? "REBIRTH" : "REBIRTHS",
				TextSize: 18,
				FontFace: Theme.fonts.bold,
				TextColor3: Color3.fromRGB(235, 238, 255),
			}),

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
					Size: UDim2.fromScale(1, 1),
					BackgroundTransparency: 1,
					Text: () => `${formatCompact(math.min(clicks(), cost()))} / ${formatCompact(cost())}`,
					TextSize: 22,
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

/** Реберты: сетка кнопок на всё окно, со скроллом и отступами. */
export function RebirthPanel() {
	const open = UiStore.isOpen("rebirth");
	const clicksSource = PlayerDataStore.getWhen<number>(open, ["Clicks"]);
	const rebirthsSource = PlayerDataStore.getWhen<number>(open, ["Rebirths"]);
	const slotsSource = PlayerDataStore.getWhen<number>(open, ["Upgrades", "RebirthSlots"]);
	const gemLevelSource = PlayerDataStore.getWhen<number>(open, ["Upgrades", "GemBoost"]);

	const clicks = () => clicksSource() ?? 0;
	const gemLevel = () => gemLevelSource() ?? 0;
	const rebirths = () => rebirthsSource() ?? 0;
	const slots = () => rebirthSlots(slotsSource() ?? 0);

	const cards: Record<number, Instance> = {
		[0]: create("UIGridLayout")({
			CellSize: UDim2.fromOffset(CARD_WIDTH, CARD_HEIGHT),
			CellPadding: UDim2.fromOffset(GAP, GAP),
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		[1]: create("UIPadding")({
			PaddingTop: new UDim(0, 8),
			PaddingBottom: new UDim(0, 12),
			PaddingLeft: new UDim(0, 8),
			PaddingRight: new UDim(0, 8),
		}),
	};
	let order = 2;
	for (const count of REBIRTH_OPTIONS) {
		cards[order] = RebirthCard(count, order, rebirths, clicks, gemLevel, slots);
		order++;
	}

	// Подсказка вместо закрытых кнопок: ведёт к апгрейду
	cards[order] = create("Frame")({
		Name: "LockedHint",
		LayoutOrder: order,
		BackgroundColor3: Color3.fromRGB(30, 32, 58),
		BorderSizePixel: 0,
		Visible: () => slots() < REBIRTH_OPTIONS.size(),

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(90, 96, 150),
			Thickness: 3,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		[2]: create("TextLabel")({
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			TextWrapped: true,
			Text: () => `LOCKED\nx${formatCompact(REBIRTH_OPTIONS[slots()])}\nUpgrades > Rebirth Buttons`,
			TextSize: 20,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(170, 176, 220),
		}),
	});

	return Window({
		name: "RebirthPanel",
		title: "REBIRTH",
		size: UDim2.fromOffset(800, 600),
		visible: UiStore.isOpen("rebirth"),
		onClose: () => UiStore.close(),
		children: [
			create("TextLabel")({
				Name: "Summary",
				Size: new UDim2(1, 0, 0, 36),
				LayoutOrder: 1,
				BackgroundTransparency: 1,
				RichText: true,
				Text: () =>
					`Rebirths <font color="#ffdc5a">${formatCompact(rebirths())}</font>    Click power <font color="#78f0ff">${multiplierText(rebirths())}</font>`,
				TextSize: 28,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(20, 20, 30),
					Thickness: 4,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),

			create("ScrollingFrame")({
				Name: "List",
				Size: new UDim2(1, 0, 1, -48),
				LayoutOrder: 2,
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				ScrollBarThickness: 8,
				ScrollBarImageColor3: Color3.fromRGB(120, 130, 180),
				CanvasSize: UDim2.fromScale(0, 0),
				AutomaticCanvasSize: Enum.AutomaticSize.Y,
				ScrollingDirection: Enum.ScrollingDirection.Y,
				VerticalScrollBarInset: Enum.ScrollBarInset.Always,
				...cards,
			}),
		],
	});
}