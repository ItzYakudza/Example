import { cleanup, create, source, spring } from "@rbxts/vide";
import { UserInputService } from "@rbxts/services";
import { ClicksController } from "client/controllers/ClicksController";
import { Effects } from "client/ui/effects/Effects";
import { setManualClickPosition } from "client/ui/effects/FeedbackEffects";
import { AutoClickerSwitch } from "client/ui/components/AutoClickerSwitch";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { CLICK_AREA_WIDTH, clickAreaPosition } from "client/ui/utils/ClickAreaPosition";
import { clickMultiplier } from "shared/config/Economy";
import { formatNumber } from "shared/utils/FormatNumber";

/** Нижняя часть интерфейса: кнопка ручного клика и переключатель автокликера. */
export function Clicks() {
	// Нажатие и наведение
	const buttonTarget = source(1);
	const [buttonScale] = spring(buttonTarget, 0.1, 0.6);
	const pressDepthTarget = source(0);
	const [pressDepth] = spring(pressDepthTarget, 0.1, 0.65);
	let isPressingButton = false;

	// Базовая сила клика и питомцы нужны для подписи над кнопкой.
	const rebirths = PlayerDataStore.get<number>(["Rebirths"]);
	const clickPowerLevel = PlayerDataStore.get<number>(["Upgrades", "ClickPower"]);
	const pets = PlayerDataStore.get<Parameters<typeof clickMultiplier>[2]>(["Pets"]);

	// Предварительная награда за обычный клик без критического множителя.
	const displayedClickAmount = () =>
		clickMultiplier(rebirths() ?? 0, clickPowerLevel() ?? 0, pets() ?? []);

	const clickAreaFrame = create("Frame")({
		Name: "ClickArea",
		Size: UDim2.fromOffset(CLICK_AREA_WIDTH, CLICK_AREA_WIDTH),
		Position: () => clickAreaPosition(),
		AnchorPoint: new Vector2(0.5, 1),
		BackgroundTransparency: 1,
		// ВАЖНО: здесь нельзя ставить Interactable: false — свойство каскадное
		// и глушит ввод у всех потомков, включая саму кнопку клика.

		[0]: create("UIScale")({
			Scale: buttonScale,
		}),

		// Награда за обычный клик — все текущие множители, кроме критического удара.
		[1]: create("TextLabel")({
			Name: "ClickAmount",
			Size: UDim2.fromOffset(240, 46),
			Position: new UDim2(0.5, 0, 0, -12),
			AnchorPoint: new Vector2(0.5, 1),
			BackgroundTransparency: 1,
			Text: () => `+${formatNumber(displayedClickAmount(), { decimals: 2 })}`,
			TextSize: 38,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			ZIndex: 3,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(35, 25, 55),
				Thickness: 4,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

		[3]: create("Frame")({
			Name: "ClickButtonBase",
			Size: () => UDim2.fromOffset(200, 214 - pressDepth()),
			Position: new UDim2(0.5, 0, 0, 214),
			AnchorPoint: new Vector2(0.5, 1),
			BackgroundColor3: Color3.fromRGB(13, 55, 112),
			BorderSizePixel: 0,
			ZIndex: 2,

			[0]: create("UICorner")({ CornerRadius: new UDim(0, 32) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(5, 8, 18),
				Thickness: 5,
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			}),

			// Верхняя интерактивная поверхность опускается вместе с основанием.
			[2]: create("ImageButton")({
				Name: "ClickButton",
				Size: UDim2.fromOffset(200, 200),
				Position: UDim2.fromScale(0.5, 0),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundColor3: Color3.fromRGB(45, 195, 255),
				BorderSizePixel: 0,
				Image: "",
				AutoButtonColor: false,
				ZIndex: 3,

				InputBegan: (input: InputObject) => {
					if (
						input.UserInputType === Enum.UserInputType.MouseButton1 ||
						input.UserInputType === Enum.UserInputType.Touch
					) {
						isPressingButton = true;
						buttonTarget(0.9);
						pressDepthTarget(12);
						const position = new Vector2(input.Position.X, input.Position.Y);
						setManualClickPosition(position);
					}
				},
				Activated: () => {
					ClicksController.fireClick();
				},
				MouseEnter: () => {
					if (!isPressingButton) buttonTarget(1.08);
				},
				MouseLeave: () => {
					buttonTarget(1);
					pressDepthTarget(0);
				},

				[0]: create("UICorner")({ CornerRadius: new UDim(0, 32) }),
				[1]: create("UIStroke")({
					Color: Color3.fromRGB(255, 255, 255),
					Transparency: 0.75,
					Thickness: 3,
					ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
				}),
				[2]: create("UIGradient")({
					Color: new ColorSequence(
						Color3.fromRGB(105, 229, 255),
						Color3.fromRGB(30, 160, 235),
					),
					Rotation: 90,
				}),
				[3]: create("ImageLabel")({
					Name: "ClickIcon",
					Size: UDim2.fromOffset(142, 142),
					Position: UDim2.fromScale(0.5, 0.5),
					AnchorPoint: new Vector2(0.5, 0.5),
					BackgroundTransparency: 1,
					Image: Assets.clickButton,
					ScaleType: Enum.ScaleType.Fit,
					ZIndex: 4,
				}),
			}),
		}),
	});

	const clicksFrame = create("Frame")({
		Name: "Clicks",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		[0]: clickAreaFrame,
		[1]: AutoClickerSwitch(),
	});

	const buttonReleaseConnection = UserInputService.InputEnded.Connect((input) => {
		if (!isPressingButton) return;
		if (
			input.UserInputType === Enum.UserInputType.MouseButton1 ||
			input.UserInputType === Enum.UserInputType.Touch
		) {
			isPressingButton = false;
			buttonTarget(1);
			pressDepthTarget(0);

			const clickButton = clickAreaFrame.FindFirstChild("ClickButton", true);
			if (clickButton?.IsA("GuiObject")) {
				const buttonPosition = clickButton.AbsolutePosition;
				const buttonSize = clickButton.AbsoluteSize;
				const layerPosition = clicksFrame.AbsolutePosition;
				const center = buttonPosition.add(new Vector2(buttonSize.X / 2, buttonSize.Y / 2));
				Effects.clickButtonRipple(
					clicksFrame,
					UDim2.fromOffset(center.X - layerPosition.X, center.Y - layerPosition.Y),
					buttonSize,
				);
			}
		}
	});
	cleanup(buttonReleaseConnection);

	// Клик по свободной области обрабатывается глобально, не перекрывая стандартный ввод камеры.
	// Если Roblox уже передал ввод GUI-кнопке/окну, не засчитываем второй клик.
	const freeAreaClickConnection = UserInputService.InputBegan.Connect((input, gameProcessedEvent) => {
		if (gameProcessedEvent) return;
		if (
			input.UserInputType === Enum.UserInputType.MouseButton1 ||
			input.UserInputType === Enum.UserInputType.Touch
		) {
			const position = new Vector2(input.Position.X, input.Position.Y);
			setManualClickPosition(position);
			Effects.clickRipple(Effects.screenPosition(position));
			ClicksController.fireClick();
		}
	});
	cleanup(freeAreaClickConnection);

	return clicksFrame;
}
