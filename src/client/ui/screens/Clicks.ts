import { create, source, spring } from "@rbxts/vide";
import { ClicksController } from "client/controllers/ClicksController";
import { PurchaseController } from "client/controllers/PurchaseController";
import { UpgradeController } from "client/controllers/UpgradeController";
import { SimButton } from "client/ui/components/SimButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { advanceCombo, comboBonus, comboCap, comboMultiplier, comboWindow } from "shared/config/ClickBonuses";
import { formatSecMs } from "shared/utils/FormatTime";

/** Нижняя часть: большая кнопка клика по центру, счётчик комбо слева и переключатель автокликера справа. */
export function Clicks() {
	// Нажатие и наведение
	const buttonTarget = source(1);
	const [buttonScale] = spring(buttonTarget, 0.1, 0.6);

	// Комбо: считаем так же, как сервер (клики чаще раза в COMBO_WINDOW секунд), для показа на экране.
	// Реальный прирост всё равно считает сервер, он приходит как «+N» над кнопкой.
	const combo = source(0);
	// Окно, потолок и прибавка комбо зависят от апгрейдов (те же формулы, что на сервере)
	const keeperLevel = PlayerDataStore.get<number>(["Upgrades", "ComboKeeper"]);
	const speedLevel = PlayerDataStore.get<number>(["Upgrades", "ComboSpeed"]);
	const powerLevel = PlayerDataStore.get<number>(["Upgrades", "ComboPower"]);
	const window = () => comboWindow(keeperLevel() ?? 0);
	const cap = () => comboCap(speedLevel() ?? 0);
	const bonus = () => comboBonus(powerLevel() ?? 0);
	const multiplier = (count: number) => comboMultiplier(count, bonus(), cap());
    const comboTimeLeft = source(0);
	const comboTarget = source(1);
	const [comboScale] = spring(comboTarget, 0.1, 0.5);
	let lastClick = 0;
    let timerId = 0;

	const registerClick = () => {
        const now = os.clock();

        const [newCombo, newLast] = advanceCombo(combo(), lastClick, now, window());
        combo(newCombo);
        lastClick = newLast;

        comboTarget(1.18);
        task.delay(0.07, () => comboTarget(1));

        timerId++;
        const currentTimer = timerId;

        task.spawn(() => {
            while (currentTimer === timerId) {
                const remaining = math.max(0, window() - (os.clock() - lastClick));
                comboTimeLeft(remaining);

                if (remaining <= 0) {
                    combo(0);
                    break;
                }

                task.wait(0.05);
            }
        });
    };

	const comboFraction = () => math.clamp(combo() / cap(), 0, 1);

	const autoLevel = PlayerDataStore.get<number>(["Upgrades", "AutoClicker"]);
	const autoBase = PlayerDataStore.get<boolean>(["Auto", "Base"]);
	const autoFast = PlayerDataStore.get<boolean>(["Auto", "Fast"]);
	const gamePasses = PlayerDataStore.get<Record<string, { Owned?: boolean }>>(["GamePasses"]);

	const hasBase = () => (autoLevel() ?? 0) > 0;
	const isBaseOn = () => autoBase() === true;
	const hasFast = () => gamePasses()?.["AutoClicker"]?.Owned === true;
	const isFastOn = () => autoFast() === true;

	return create("Frame")({
		Name: "Clicks",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		[0]: create("Frame")({
			Name: "ClickArea",
			Size: UDim2.fromOffset(220, 220),
			Position: new UDim2(0.5, 0, 1, -78),
			AnchorPoint: new Vector2(0.5, 1),
			BackgroundTransparency: 1,

			[0]: create("UIScale")({
				Scale: buttonScale,
			}),

			// Небольшая тень под кнопкой
			[1]: create("Frame")({
				Name: "Shadow",
				Size: UDim2.fromOffset(110, 14),
				Position: new UDim2(0.5, 0, 1, -2),
				AnchorPoint: new Vector2(0.5, 1),
				BackgroundColor3: Color3.fromRGB(0, 0, 0),
				BackgroundTransparency: 0.75,
				BorderSizePixel: 0,
				ZIndex: 1,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),

			[2]: create("ImageButton")({
				Name: "ClickButton",
				Size: UDim2.fromOffset(200, 200),
				Position: new UDim2(0.5, 0, 0, 0),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundTransparency: 1,
				Image: Assets.clickButton,
				ScaleType: Enum.ScaleType.Fit,
				AutoButtonColor: false,
				ZIndex: 2,

				Activated: () => {
					ClicksController.fireClick();
					registerClick();
				},
				MouseEnter: () => buttonTarget(1.08),
				MouseLeave: () => buttonTarget(1),
				MouseButton1Down: () => buttonTarget(0.9),
				MouseButton1Up: () => buttonTarget(1.08),
			}),
		}),

		[2]: create("Frame")({
			Name: "Combo",
			Size: UDim2.fromOffset(340, 64),
			Position: new UDim2(0.5, -150, 1, -110),
			AnchorPoint: new Vector2(1, 0.5),
			BackgroundTransparency: 1,
			Visible: () => combo() >= 2,

			[0]: create("UIScale")({ Scale: comboScale }),
			[1]: create("TextLabel")({
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: () => `COMBO x${string.format("%.2f", multiplier(combo()))}`,
				TextSize: 40,
				FontFace: Theme.fonts.display,
				TextColor3: () => Color3.fromRGB(255, math.floor(240 - 170 * comboFraction()), math.floor(120 - 90 * comboFraction())),
				TextXAlignment: Enum.TextXAlignment.Right,

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(40, 20, 0),
					Thickness: 5,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),

            [2]: create("TextLabel")({
                Name: "ExpiresAt",
                Size: new UDim2(1, -20, 0, 22),
                Position: new UDim2(1, -2, 1, 10),
                AnchorPoint: new Vector2(1, 1),
                BackgroundTransparency: 1,
                Text: () => `${formatSecMs(comboTimeLeft())}`,
                TextSize: 22,
                FontFace: Theme.fonts.display,
                TextColor3: Color3.fromRGB(255, 255, 255),
                TextXAlignment: Enum.TextXAlignment.Right,
            }),

            [3]: create("Frame")({
                Name: "ComboTimer",
                Size: new UDim2(0.55, 0, 0, 5),
                Position: new UDim2(1, -2, 1, 15),
                AnchorPoint: new Vector2(1, 0),
                BackgroundColor3: Color3.fromRGB(20, 20, 30),
                BackgroundTransparency: 0.6,
                BorderSizePixel: 0,

                [0]: create("UICorner")({CornerRadius: new UDim(1, 0),}),

                [1]: create("Frame")({
                    Name: "Fill",
                    Size: () => UDim2.fromScale(math.clamp(comboTimeLeft() / window(), 0, 1), 1,),
                    BackgroundColor3: () => Color3.fromRGB(255, 255 - 190 * (1 - comboTimeLeft() / window()), 255 - 255 * (1 - comboTimeLeft() / window())),
                    BorderSizePixel: 0,

                    [0]: create("UICorner")({CornerRadius: new UDim(1, 0),}),
                }),
            }),
		}),

		// ===== ПЕРЕКЛЮЧАТЕЛЬ АВТО =====
		[1]: (() => {
			const switchTarget = source(1);
			const [switchScale] = spring(switchTarget, 0.1, 0.6);

			const circleTarget = source(0);
			const [circleX] = spring(circleTarget, 0.16, 0.72);

			const mode = () => {
				if (isFastOn()) return "Fast";
				if (isBaseOn()) return "Base";
				return "Off";
			};

			// Начальная позиция
			const initial = mode();
			if (initial === "Base") circleTarget(0.5);
			else if (initial === "Fast") circleTarget(1);
			else circleTarget(0);

			const cycleMode = () => {
				const current = mode();
				let nextMode: "Off" | "Base" | "Fast";

				if (current === "Off") {
					nextMode = "Base";
				} else if (current === "Base") {
					nextMode = "Fast";
				} else {
					nextMode = "Off";
				}

				if (nextMode === "Base" && !hasBase()) {
					nextMode = "Fast";
				}

				if (nextMode === "Fast" && !hasFast()) {
					PurchaseController.promptGamePass("AutoClicker");
					nextMode = "Off";
				}

				// Сбрасываем
				if (isBaseOn()) UpgradeController.setAuto("Base", false);
				if (isFastOn()) UpgradeController.setAuto("Fast", false);

				// Включаем нужный
				if (nextMode === "Base") {
					UpgradeController.setAuto("Base", true);
				} else if (nextMode === "Fast") {
					UpgradeController.setAuto("Fast", true);
				}
			};

			const circleColor = () => {
				if (mode() === "Off") {
					return new ColorSequence(
						Color3.fromRGB(255, 95, 95),
						Color3.fromRGB(190, 40, 50)
					);
				}
				return new ColorSequence(
					Color3.fromRGB(95, 255, 145),
					Color3.fromRGB(25, 175, 85)
				);
			};

			return create("Frame")({
				Name: "AutoSwitcher",
				Size: new UDim2(0, 0, 0, 56),
				AutomaticSize: Enum.AutomaticSize.X, // ← авто-ширина
				Position: new UDim2(0.5, 0, 1, -22),
				AnchorPoint: new Vector2(0.5, 1),
				BackgroundTransparency: 1,

				[0]: create("UIScale")({
					Scale: switchScale,
				}),

				[1]: create("TextButton")({
					Name: "Track",
					Size: new UDim2(0, 300, 1, 0), // минимальная комфортная ширина
					BackgroundColor3: Color3.fromRGB(18, 20, 32),
					BorderSizePixel: 0,
					Text: "",
					AutoButtonColor: false,

					Activated: cycleMode,
					MouseEnter: () => switchTarget(1.08),
					MouseLeave: () => switchTarget(1),
					MouseButton1Down: () => switchTarget(0.9),
					MouseButton1Up: () => switchTarget(1.08),

					[0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
					[1]: create("UIStroke")({
						Color: Color3.fromRGB(48, 52, 78),
						Thickness: 2.5,
					}),

					// Разделители
					[2]: create("Frame")({
						Name: "Divider1",
						Size: new UDim2(0, 2, 0.55, 0),
						Position: UDim2.fromScale(1 / 3, 0.5),
						AnchorPoint: new Vector2(0.5, 0.5),
						BackgroundColor3: Color3.fromRGB(55, 60, 90),
						BackgroundTransparency: 0.45,
						BorderSizePixel: 0,
					}),
					[3]: create("Frame")({
						Name: "Divider2",
						Size: new UDim2(0, 2, 0.55, 0),
						Position: UDim2.fromScale(2 / 3, 0.5),
						AnchorPoint: new Vector2(0.5, 0.5),
						BackgroundColor3: Color3.fromRGB(55, 60, 90),
						BackgroundTransparency: 0.45,
						BorderSizePixel: 0,
					}),

					// ===== OFF =====
					[4]: create("TextLabel")({
						Name: "LabelOff",
						Size: new UDim2(1 / 3, 0, 0, 22),
						Position: new UDim2(0, 0, 0, 5),          // выше круга
						BackgroundTransparency: 1,
						Text: "OFF",
						TextSize: 17,
						FontFace: Theme.fonts.display,
						TextColor3: () =>
							mode() === "Off"
								? Color3.fromRGB(255, 255, 255)
								: Color3.fromRGB(145, 150, 175),
						TextYAlignment: Enum.TextYAlignment.Center,
						ZIndex: 2,
					}),

					// ===== BASE =====
					[5]: create("TextLabel")({
						Name: "LabelBase",
						Size: new UDim2(1 / 3, 0, 0, 22),
						Position: new UDim2(1 / 3, 0, 0, 5),       // выше круга
						BackgroundTransparency: 1,
						Text: "BASE",
						TextSize: 17,
						FontFace: Theme.fonts.display,
						TextColor3: () => {
							if (!hasBase()) return Color3.fromRGB(90, 95, 120);
							return mode() === "Base"
								? Color3.fromRGB(255, 255, 255)
								: Color3.fromRGB(145, 150, 175);
						},
						TextYAlignment: Enum.TextYAlignment.Center,
						ZIndex: 2,
					}),

					// Замок BASE (тоже выше)
					[6]: create("ImageLabel")({
						Name: "LockBase",
						Size: UDim2.fromOffset(15, 15),
						Position: new UDim2(0.5, 30, 0, 8),        // справа от текста, выше
						AnchorPoint: new Vector2(0, 0),
						BackgroundTransparency: 1,
						Image: Assets.lock,
						ImageTransparency: 0.1,
						ScaleType: Enum.ScaleType.Fit,
						Visible: () => !hasBase(),
						ZIndex: 3,
					}),

					// ===== FAST =====
					[7]: create("TextLabel")({
						Name: "LabelFast",
						Size: new UDim2(1 / 3, 0, 0, 22),
						Position: new UDim2(2 / 3, 0, 0, 5),       // выше круга
						BackgroundTransparency: 1,
						Text: "FAST",
						TextSize: 17,
						FontFace: Theme.fonts.display,
						TextColor3: () => {
							if (!hasFast()) return Color3.fromRGB(90, 95, 120);
							return mode() === "Fast"
								? Color3.fromRGB(255, 255, 255)
								: Color3.fromRGB(145, 150, 175);
						},
						TextYAlignment: Enum.TextYAlignment.Center,
						ZIndex: 2,
					}),

					// Замок FAST (тоже выше)
					[8]: create("ImageLabel")({
						Name: "LockFast",
						Size: UDim2.fromOffset(15, 15),
						Position: new UDim2(5 / 6, 30, 0, 8),       // справа от текста, выше
						AnchorPoint: new Vector2(0, 0),
						BackgroundTransparency: 1,
						Image: Assets.lock,
						ImageTransparency: 0.1,
						ScaleType: Enum.ScaleType.Fit,
						Visible: () => !hasFast(),
						ZIndex: 3,
					}),

					// Кружок
					[9]: create("Frame")({
						Name: "Circle",
						Size: UDim2.fromOffset(38, 38),
						Position: () => {
							const desired = isFastOn() ? 1 : isBaseOn() ? 0.5 : 0;

							if (math.abs(circleTarget() - desired) > 0.001) {
								circleTarget(desired);
							}

							const x = 1 / 6 + circleX() * (2 / 3);
							return new UDim2(x, 0, 0.5, 0);
						},
						AnchorPoint: new Vector2(0.5, 0.5),
						BackgroundColor3: Color3.fromRGB(255, 255, 255),
						BorderSizePixel: 0,
						ZIndex: 4,

						[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
						[1]: create("UIStroke")({
							Color: Color3.fromRGB(12, 14, 24),
							Thickness: 3,
						}),
						[2]: create("UIGradient")({
							Color: circleColor,
							Rotation: 90,
						}),
					}),
				}),
			});
		})(),
	});
}