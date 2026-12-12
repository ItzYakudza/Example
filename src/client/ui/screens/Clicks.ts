import { cleanup, create } from "@rbxts/vide";
import { UserInputService } from "@rbxts/services";
import { ClicksController } from "client/controllers/ClicksController";
import { Effects } from "client/ui/effects/Effects";
import { setManualClickPosition } from "client/ui/effects/FeedbackEffects";
import { AutoClickerSwitch } from "client/ui/components/AutoClickerSwitch";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { CLICK_AREA_WIDTH, clickAreaPosition } from "client/ui/utils/ClickAreaPosition";
import { clickMultiplier } from "shared/config/Economy";
import { formatNumber } from "shared/utils/FormatNumber";

/** Нижняя часть интерфейса: кнопка ручного клика и переключатель автокликера. */
export function Clicks() {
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
				Thickness: Theme.sizes.strokeStrong,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

		[3]: FeatureButton({
			name: "ClickButton",
			size: UDim2.fromOffset(200, 214),
			position: new UDim2(0.5, 0, 1, -107),
			anchorPoint: new Vector2(0.5, 0.5),
			gradient: new ColorSequence(Color3.fromRGB(105, 229, 255), Color3.fromRGB(30, 160, 235)),
			cornerRadius: 32,
			lipHeight: 14,
			outlineColor: Color3.fromRGB(5, 8, 18),
			outlineThickness: 5,
			hoverScale: 1.08,
			pressScale: 0.9,
			zIndex: 2,
			content: create("ImageLabel")({
				Name: "ClickIcon",
				Size: UDim2.fromOffset(142, 142),
				Position: UDim2.fromScale(0.5, 0.5),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Image: Assets.clickButton,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 6,
			}),
			onPressStart: (input) => {
				isPressingButton = true;
				setManualClickPosition(new Vector2(input.Position.X, input.Position.Y));
			},
			onClick: () => ClicksController.fireClick(),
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
			

			const clickButton = clickAreaFrame.FindFirstChild("Button", true);
			if (clickButton?.IsA("GuiObject")) {
				const buttonPosition = clickButton.AbsolutePosition;
				const buttonSize = clickButton.AbsoluteSize;
				const layerPosition = clicksFrame.AbsolutePosition;
				const center = buttonPosition.add(new Vector2(buttonSize.X / 2, buttonSize.Y / 2));
				Effects.clickButtonRipple(
					clicksFrame,
					new UDim2(0.5, 0, 0, 925),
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
