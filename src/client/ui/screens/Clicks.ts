import { create, source, spring, cleanup } from "@rbxts/vide";
import { ClicksController } from "client/controllers/ClicksController";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { createCounter } from "client/ui/utils/animateNumber";
import { Theme } from "client/ui/theme/Theme";
import { Assets } from "client/ui/theme/Assets";
import { formatCompact } from "shared/utils/FormatNumber";

const CLICK_IMAGE = Assets.clickButton;

/**
 * Clicks UI: число плавно догоняет значение с сервера (пружина, см. animateNumber.ts).
 * Listens to Init (snapshot) and Set (clicks / rewards).
 */
export function Clicks() {
	const display = source(0);
	// Пружинный счётчик: частые клики плавно догоняют цель, без перезапуска анимации
	const counter = createCounter(0, (v) => display(v));

	// «Пульс» числа: короткое увеличение при каждом приросте
	const pulseTarget = source(1);
	const [pulse] = spring(pulseTarget, 0.14, 0.5);
	const triggerPulse = () => {
		pulseTarget(1.14);
		task.delay(0.06, () => pulseTarget(1));
	};

	// Кнопка: наведение и нажатие
	const buttonTarget = source(1);
	const [buttonScale] = spring(buttonTarget, 0.1, 0.6);

	const disconnect = PlayerDataController.onChanged.connect((_data, action) => {
		// Снимок / первая загрузка: показываем значение сразу
		if (action.Type === "Init") {
			counter.set(action.Data.Clicks, true);
			return;
		}

		if (action.Path[0] !== "Clicks" || !typeIs(action.Value, "number")) return;
		counter.set(action.Value);
		triggerPulse();
	});

	cleanup(() => {
		disconnect();
		counter.destroy();
	});

	// Already had snapshot before mount
	if (PlayerDataController.isReady()) {
		counter.set(ClicksController.getClicks(), true);
	}

	return create("Frame")({
		Name: "Clicks",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		// ---------- Верх: счётчик кликов ----------
		[0]: create("Frame")({
			Name: "Counter",
			Size: UDim2.fromOffset(480, 120),
			Position: new UDim2(0.5, 0, 0, 32),
			AnchorPoint: new Vector2(0.5, 0),
			BackgroundTransparency: 1,

			[0]: create("UIScale")({
				Scale: pulse,
			}),

			[1]: create("TextLabel")({
				Name: "Caption",
				Size: new UDim2(1, 0, 0, 36),
				BackgroundTransparency: 1,
				Text: "CLICKS",
				TextSize: 28,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(20, 20, 30),
					Thickness: 3,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),

			[2]: create("TextLabel")({
				Name: "ClicksLabel",
				Size: new UDim2(1, 0, 0, 84),
				Position: UDim2.fromOffset(0, 30),
				BackgroundTransparency: 1,
				Text: () => formatCompact(display()),
				TextSize: 72,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				// Золотой градиент по тексту + толстая тёмная обводка
				[0]: create("UIGradient")({
					Color: new ColorSequence(Color3.fromRGB(255, 245, 130), Color3.fromRGB(255, 160, 30)),
					Rotation: 90,
				}),
				[1]: create("UIStroke")({
					Color: Color3.fromRGB(70, 35, 0),
					Thickness: 6,
                    LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
		}),

		// ---------- Низ: кнопка клика по центру ----------
		[1]: create("Frame")({
			Name: "ClickArea",
			Size: UDim2.fromOffset(220, 220),
			Position: new UDim2(0.5, 0, 1, -40),
			AnchorPoint: new Vector2(0.5, 1),
			BackgroundTransparency: 1,

			[0]: create("UIScale")({
				Scale: buttonScale,
			}),

			// Мягкая тень под кнопкой
			[1]: create("Frame")({
				Name: "Shadow",
				Size: UDim2.fromOffset(170, 20),
				Position: new UDim2(0.5, 0, 1, -4),
				AnchorPoint: new Vector2(0.5, 1),
				BackgroundColor3: Color3.fromRGB(0, 0, 0),
				BackgroundTransparency: 0.65,
				BorderSizePixel: 0,
				ZIndex: 1,

				[0]: create("UICorner")({
					CornerRadius: new UDim(1, 0),
				}),
			}),

			[2]: create("ImageButton")({
				Name: "ClickButton",
				Size: UDim2.fromOffset(200, 200),
				Position: new UDim2(0.5, 0, 0, 0),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundTransparency: 1,
				Image: CLICK_IMAGE,
				ScaleType: Enum.ScaleType.Fit,
				AutoButtonColor: false,
				ZIndex: 2,

				Activated: () => {
					ClicksController.fireClick();
				},
				MouseEnter: () => buttonTarget(1.08),
				MouseLeave: () => buttonTarget(1),
				MouseButton1Down: () => buttonTarget(0.9),
				MouseButton1Up: () => buttonTarget(1.08),
			}),
		}),
	});
}
