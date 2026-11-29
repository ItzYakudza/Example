import { create } from "@rbxts/vide";
import { RebirthController } from "client/controllers/RebirthController";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { MAX_REBIRTHS, clickMultiplier, rebirthCost, rebirthGems } from "shared/config/Economy";
import { formatCompact } from "shared/utils/FormatNumber";

function multiplierText(rebirths: number): string {
	return `x${string.format("%.1f", clickMultiplier(rebirths))}`;
}

/** Окно ребертов: прогресс до следующего, награда и кнопка. Условия на сервере проверяются заново. */
export function RebirthPanel() {
	const clicksSource = PlayerDataStore.get<number>(["Clicks"]);
	const rebirthsSource = PlayerDataStore.get<number>(["Rebirths"]);

	const clicks = () => clicksSource() ?? 0;
	const rebirths = () => rebirthsSource() ?? 0;
	const maxed = () => rebirths() >= MAX_REBIRTHS;
	const cost = () => rebirthCost(rebirths());
	const canRebirth = () => !maxed() && clicks() >= cost();
	const progress = () => (maxed() ? 1 : math.clamp(clicks() / cost(), 0, 1));

	return Window({
		name: "RebirthPanel",
		title: "Rebirth",
		size: UDim2.fromOffset(800, 600),
		visible: UiStore.isOpen("rebirth"),
		onClose: () => UiStore.close(),
		children: [
			// Сколько ребертов уже сделано
			create("TextLabel")({
				Name: "Count",
				Size: new UDim2(1, 0, 0, 44),
				LayoutOrder: 1,
				BackgroundTransparency: 1,
				Text: () => `Rebirths: ${formatCompact(rebirths())}`,
				TextSize: 34,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(20, 20, 30),
					Thickness: 4,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),

			// Полоса прогресса
			create("Frame")({
				Name: "Progress",
				Size: new UDim2(1, 0, 0, 48),
				LayoutOrder: 2,
				BackgroundColor3: Color3.fromRGB(20, 22, 44),
				BorderSizePixel: 0,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("UIStroke")({
					Color: Color3.fromRGB(10, 11, 24),
					Thickness: 3,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
				[2]: create("Frame")({
					Name: "Fill",
					Size: () => UDim2.fromScale(progress(), 1),
					BackgroundColor3: Color3.fromRGB(90, 220, 110),
					BorderSizePixel: 0,

					[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				}),
				[3]: create("TextLabel")({
					Name: "Text",
					Size: UDim2.fromScale(1, 1),
					BackgroundTransparency: 1,
					Text: () => (maxed() ? "MAX" : `${formatCompact(clicks())} / ${formatCompact(cost())}`),
					TextSize: 26,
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
			create("TextLabel")({
				Name: "Reward",
				Size: new UDim2(1, 0, 0, 72),
				LayoutOrder: 3,
				BackgroundTransparency: 1,
				Text: () =>
					maxed()
						? "You reached the maximum rebirth."
						: `Reward: +${formatCompact(rebirthGems(rebirths()))} gems\nClick power: ${multiplierText(rebirths())} > ${multiplierText(rebirths() + 1)}\nClicks reset to 0`,
				TextSize: 22,
				FontFace: Theme.fonts.bold,
				TextColor3: Color3.fromRGB(215, 220, 245),
			}),

			// Кнопка
			create("TextButton")({
				Name: "RebirthButton",
				Size: new UDim2(1, 0, 0, 64),
				LayoutOrder: 4,
				BackgroundColor3: () => (canRebirth() ? Color3.fromRGB(70, 200, 100) : Color3.fromRGB(85, 88, 110)),
				Text: () => (maxed() ? "MAX" : "REBIRTH"),
				TextSize: 34,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),
				AutoButtonColor: () => canRebirth(),
				Active: () => canRebirth(),
				Activated: () => {
					if (canRebirth()) RebirthController.fireRebirth();
				},

				[0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
				[1]: create("UIStroke")({
					Color: Color3.fromRGB(15, 40, 20),
					Thickness: 4,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
		],
	});
}
