import { cleanup, create, source, spring } from "@rbxts/vide";
import { UserInputService } from "@rbxts/services";
import { ClicksController } from "client/controllers/ClicksController";
import { Effects } from "client/ui/effects/Effects";
import { setManualClickPosition } from "client/ui/effects/FeedbackEffects";
import { AutoClickerSwitch } from "client/ui/components/AutoClickerSwitch";
import { AutoRebirthToggle } from "client/ui/components/AutoRebirthToggle";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { CLICK_AREA_WIDTH, clickAreaPosition } from "client/ui/utils/ClickAreaPosition";
import { clickMultiplier } from "shared/config/Economy";
import { formatNumber } from "shared/utils/FormatNumber";

/** Нижняя часть: большая кнопка клика, переключатель автоклика и авто-ребирта. */
export function Clicks() {
	// Нажатие и наведение
	const buttonTarget = source(1);
	const [buttonScale] = spring(buttonTarget, 0.1, 0.6);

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

		// Небольшая тень под кнопкой
		[2]: create("Frame")({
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

		[3]: create("ImageButton")({
			Name: "ClickButton",
			Size: UDim2.fromOffset(200, 200),
			Position: new UDim2(0.5, 0, 0, 0),
			AnchorPoint: new Vector2(0.5, 0),
			BackgroundTransparency: 1,
			Image: Assets.clickButton,
			ScaleType: Enum.ScaleType.Fit,
			AutoButtonColor: false,
			ZIndex: 2,

			InputBegan: (input: InputObject) => {
				if (
					input.UserInputType === Enum.UserInputType.MouseButton1 ||
					input.UserInputType === Enum.UserInputType.Touch
				) {
					buttonTarget(0.9);
					const position = new Vector2(input.Position.X, input.Position.Y);
					setManualClickPosition(position);
					Effects.clickRipple(Effects.screenPosition(position));
				}
			},
			Activated: () => {
				ClicksController.fireClick();
			},
			MouseEnter: () => buttonTarget(1.08),
			MouseLeave: () => buttonTarget(1),
			MouseButton1Up: () => buttonTarget(1.08),
		}),
		[4]: AutoRebirthToggle(),
	});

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

	return create("Frame")({
		Name: "Clicks",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		[0]: clickAreaFrame,
		[1]: AutoClickerSwitch(),

	});
}
