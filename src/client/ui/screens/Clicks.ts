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
	const hasPro = () => gamePasses()?.["AutoClickerPro"]?.Owned === true;
	const isFastOn = () => autoFast() === true;

	return create("Frame")({
		Name: "Clicks",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		[0]: create("Frame")({
			Name: "ClickArea",
			Size: UDim2.fromOffset(220, 220),
			Position: new UDim2(0.5, 0, 1, -40),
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

		// Комбо слева от кнопки: растёт и краснеет по мере серии кликов
		[2]: create("Frame")({
			Name: "Combo",
			Size: UDim2.fromOffset(340, 64),
			Position: new UDim2(0.5, -140, 1, -80),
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

		[1]: (() => {
			const autoTarget = source(1);
			const [autoScale] = spring(autoTarget, 0.1, 0.6);

			return create("Frame")({
				Name: "AutoBase",
				Size: UDim2.fromOffset(150, 150),
				Position: new UDim2(0.5, -130, 1, -36),
				AnchorPoint: new Vector2(1, 1),
				BackgroundTransparency: 1,
				Visible: hasBase,

				[0]: create("UIScale")({ Scale: autoScale }),

				[1]: create("ImageButton")({
					Name: "Icon",
					Size: UDim2.fromScale(1, 1),
					BackgroundTransparency: 1,
					Image: Assets.clickButton,
					ScaleType: Enum.ScaleType.Fit,
					AutoButtonColor: false,
					ZIndex: 2,

					Activated: () => UpgradeController.setAuto("Base", !isBaseOn()),
					MouseEnter: () => autoTarget(1.08),
					MouseLeave: () => autoTarget(1),
					MouseButton1Down: () => autoTarget(0.9),
					MouseButton1Up: () => autoTarget(1.08),
				}),

				[2]: create("Frame")({
					Name: "Status",
					Size: UDim2.fromOffset(28, 28),
					Position: UDim2.fromOffset(0, 0),
					BackgroundColor3: Color3.fromRGB(255, 255, 255),
					BorderSizePixel: 0,
					ZIndex: 4,

					[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
					[1]: create("UIStroke")({
						Color: Color3.fromRGB(15, 16, 32),
						Thickness: 3,
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
					}),
					[2]: create("UIGradient")({
						Color: () =>
							isBaseOn()
								? new ColorSequence(Color3.fromRGB(120, 255, 140), Color3.fromRGB(30, 180, 80))
								: new ColorSequence(Color3.fromRGB(255, 130, 130), Color3.fromRGB(190, 40, 50)),
						Rotation: 90,
					}),
				}),

				[3]: create("TextLabel")({
					Name: "Label",
					Size: new UDim2(1, 0, 0, 26),
					Position: new UDim2(0.5, 0, 1.1, 0),
					AnchorPoint: new Vector2(0.5, 1),
					BackgroundTransparency: 1,
					Text: "AUTO",
					TextSize: 22,
					FontFace: Theme.fonts.display,
					TextColor3: Color3.fromRGB(255, 255, 255),
					ZIndex: 3,

					[0]: create("UIStroke")({
						Color: Color3.fromRGB(20, 20, 30),
						Thickness: 3,
						LineJoinMode: Enum.LineJoinMode.Bevel,
					}),
				}),
			});
		})(),

		[3]: (() => {
			const autoTarget = source(1);
			const [autoScale] = spring(autoTarget, 0.1, 0.6);

			return create("Frame")({
				Name: "AutoFast",
				Size: UDim2.fromOffset(150, 150),
				Position: new UDim2(0.5, 130, 1, -36),
				AnchorPoint: new Vector2(0, 1),
				BackgroundTransparency: 1,
				Visible: true,

				[0]: create("UIScale")({ Scale: autoScale }),

				[1]: create("ImageButton")({
					Name: "Icon",
					Size: UDim2.fromScale(1, 1),
					BackgroundTransparency: 1,
					Image: Assets.clickButton,
					ScaleType: Enum.ScaleType.Fit,
					AutoButtonColor: false,
					ZIndex: 2,

					Activated: () => {
						if (!hasPro()) {
							PurchaseController.promptGamePass("AutoClickerPro");
							return;
						}
						UpgradeController.setAuto("Fast", !isFastOn());
					},
					MouseEnter: () => autoTarget(1.08),
					MouseLeave: () => autoTarget(1),
					MouseButton1Down: () => autoTarget(0.9),
					MouseButton1Up: () => autoTarget(1.08),
				}),

				[2]: create("Frame")({
					Name: "Status",
					Size: UDim2.fromOffset(28, 28),
					Position: new UDim2(1, 2, 0, 0),
					AnchorPoint: new Vector2(1, 0),
					BackgroundColor3: Color3.fromRGB(255, 255, 255),
					BorderSizePixel: 0,
					ZIndex: 4,

					[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
					[1]: create("UIStroke")({
						Color: Color3.fromRGB(15, 16, 32),
						Thickness: 3,
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
					}),
					[2]: create("UIGradient")({
						Color: () => {
							if (!hasPro()) {
								return new ColorSequence(
									Color3.fromRGB(255, 220, 120),
									Color3.fromRGB(220, 160, 40),
								);
							}
							return isFastOn()
								? new ColorSequence(Color3.fromRGB(120, 255, 140), Color3.fromRGB(30, 180, 80))
								: new ColorSequence(Color3.fromRGB(255, 130, 130), Color3.fromRGB(190, 40, 50));
						},
						Rotation: 90,
					}),
				}),

				[3]: create("TextLabel")({
					Name: "Label",
					Size: new UDim2(1, 0, 0, 26),
					Position: new UDim2(0.5, 0, 1.1, 0),
					AnchorPoint: new Vector2(0.5, 1),
					BackgroundTransparency: 1,
					Text: () => (hasPro() ? "PRO" : "PRO $"),
					TextSize: 22,
					FontFace: Theme.fonts.display,
					TextColor3: Color3.fromRGB(255, 255, 255),
					ZIndex: 3,

					[0]: create("UIStroke")({
						Color: Color3.fromRGB(20, 20, 30),
						Thickness: 3,
						LineJoinMode: Enum.LineJoinMode.Bevel,
					}),
				}),
			});
		})(),
	});
}
