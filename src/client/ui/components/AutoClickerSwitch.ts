import { cleanup, create, effect, source, spring } from "@rbxts/vide";
import { UserInputService } from "@rbxts/services";
import { PurchaseController } from "client/controllers/PurchaseController";
import { UpgradeController } from "client/controllers/UpgradeController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { autoClickRate, FAST_AUTO_RATE } from "shared/config/Upgrades";

type AutoMode = "Off" | "Free" | "Fast";

/** Три сегмента слайдера слева направо. */
const MODES: readonly AutoMode[] = ["Off", "Free", "Fast"];

/** Подписи сегментов. */
const MODE_LABELS: Record<AutoMode, string> = { Off: "OFF", Free: "FREE", Fast: "FAST" };

/**
 * Прежний градиент кружка: красный в OFF, «симуляторный» зелёный в остальных режимах.
 * Режим читается по позиции кружка и подписям, отдельных цветных заливок под сегментами нет.
 */
const KNOB_OFF = { top: Color3.fromRGB(255, 95, 95), bottom: Color3.fromRGB(190, 40, 50) };
const KNOB_ON = { top: Color3.fromRGB(95, 255, 145), bottom: Color3.fromRGB(25, 175, 85) };
const KNOB_LOCKED = { top: Color3.fromRGB(150, 155, 180), bottom: Color3.fromRGB(85, 90, 115) };

const TRACK_WIDTH = 300;
const TRACK_HEIGHT = 48;

/**
 * Слайдер автокликера: OFF / FREE / FAST.
 *
 * Режим выбирается кликом по сегменту или перетаскиванием кружка (с привязкой к ближайшему),
 * кружок едет за пружиной. Сервер — источник правды: выбор сразу уходит в SetAuto, а кружок
 * оптимистично показывает выбранный режим, пока сервер не подтвердит.
 * Закрытый FAST открывает покупку геймпасса, закрытый FREE — панель апгрейдов.
 */
export function AutoClickerSwitch() {
	// --- Состояние из данных игрока ---
	const autoLevel = PlayerDataStore.get<number>(["Upgrades", "AutoClicker"]);
	const autoBase = PlayerDataStore.get<boolean>(["AutoClick", "Free"]);
	const autoFast = PlayerDataStore.get<boolean>(["AutoClick", "Fast"]);
	const gamePasses = PlayerDataStore.get<Record<string, { Owned?: boolean }>>(["GamePasses"]);

	const hasBase = () => (autoLevel() ?? 0) > 0;
	const hasFast = () => gamePasses()?.["AutoClicker"]?.Owned === true;
	const isBaseOn = () => autoBase() === true;
	const isFastOn = () => autoFast() === true;
	const isOwned = (m: AutoMode) => m === "Off" || (m === "Free" ? hasBase() : hasFast());
	const serverMode = (): AutoMode => (isFastOn() ? "Fast" : isBaseOn() ? "Free" : "Off");

	// Оптимистичный режим: пока сервер не прислал подтверждение, показываем выбор игрока
	const pending = source<AutoMode | undefined>(undefined);
	effect(() => {
		const p = pending();
		if (p !== undefined && p === serverMode()) pending(undefined);
	});
	const mode = (): AutoMode => pending() ?? serverMode();
	const indexOfMode = (m: AutoMode) => (m === "Off" ? 0 : m === "Free" ? 1 : 2);
	const centerOf = (index: number) => 1 / 6 + index / 3;
	const indexFromFraction = (f: number) => math.clamp(math.floor(f * 3), 0, 2);

	// --- Перетаскивание, наведение, тряска ---
	const dragging = source(false);
	const dragFraction = source(0);
	const hoverIndex = source(-1);
	const shakeX = source(0);
	let lastPointerEnd = -10;

	const [knobX] = spring(() => (dragging() ? dragFraction() : centerOf(indexOfMode(mode()))), 0.16, 0.72);

	const knobScaleTarget = source(1);
	const [knobScale] = spring(knobScaleTarget, 0.12, 0.6);

	const switchTarget = source(1);
	const [switchScale] = spring(switchTarget, 0.1, 0.6);

	const knobColors = () => {
		// Пока тянем над закрытым сегментом — серый, чтобы сразу читалось «сюда нельзя»
		if (dragging() && !isOwned(MODES[indexFromFraction(dragFraction())])) return KNOB_LOCKED;
		return mode() === "Off" ? KNOB_OFF : KNOB_ON;
	};

	/**
	 * Насколько подпись сегмента спрятана под кружком: 0 — видна полностью, 0.92 — почти не видна.
	 * Текст не «просвечивает» сквозь круг и не обрезается им — он плавно тает, пока кружок рядом,
	 * и возвращается, когда тот уезжает. Так проезд кружка выглядит чисто, без каши из букв.
	 */
	const labelFade = (m: AutoMode) => {
		const distance = math.abs(knobX() - centerOf(indexOfMode(m)));
		const fade = math.clamp((distance - 0.055) / 0.13, 0, 1);
		return (1 - fade) * 0.92;
	};

	// --- Выбор режима ---
	let shaking = false;
	const deny = (target: AutoMode) => {
		// Данные ещё грузятся — не показываем покупку раньше времени
		if (!PlayerDataStore.isReady()) return;
		if (target === "Fast") {
			PurchaseController.promptGamePass("AutoClicker");
		} else if (target === "Free") {
			// FREE покупается апгрейдом — открываем панель апгрейдов
			if (UiStore.active() !== "upgrades") UiStore.toggle("upgrades");
		}
		// Тряска кружка: режим недоступен
		if (shaking) return;
		shaking = true;
		task.spawn(() => {
			for (const offset of [5, -5, 4, -4, 2, -2, 0]) {
				shakeX(offset);
				task.wait(0.035);
			}
			shaking = false;
		});
	};

	const selectMode = (target: AutoMode) => {
		if (target === mode()) return;
		if (!isOwned(target)) {
			deny(target);
			return;
		}
		pending(target);
		// Страховка: если сервер не подтвердил за 2 с, откатываемся к серверному режиму
		task.delay(2, () => {
			if (pending() === target) pending(undefined);
		});
		if (target !== "Free" && isBaseOn()) UpgradeController.setAuto("Free", false);
		if (target !== "Fast" && isFastOn()) UpgradeController.setAuto("Fast", false);
		if (target === "Free") UpgradeController.setAuto("Free", true);
		else if (target === "Fast") UpgradeController.setAuto("Fast", true);
	};

	// --- Перетаскивание кружка ---
	let track: TextButton;
	const fractionFromX = (x: number) =>
		math.clamp((x - track.AbsolutePosition.X) / math.max(track.AbsoluteSize.X, 1), 0, 1);
	const clampDrag = (f: number) => math.clamp(f, 0.08, 0.92);

	let moveConn: RBXScriptConnection | undefined;
	let endConn: RBXScriptConnection | undefined;
	const stopDrag = () => {
		moveConn?.Disconnect();
		endConn?.Disconnect();
		moveConn = undefined;
		endConn = undefined;
		dragging(false);
		knobScaleTarget(1);
	};
	effect(() => {
		cleanup(stopDrag);
	});

	const beginDrag = (input: InputObject) => {
		if (dragging()) return;
		lastPointerEnd = os.clock();
		dragging(true);
		knobScaleTarget(1.12);
		dragFraction(clampDrag(fractionFromX(input.Position.X)));
		moveConn = UserInputService.InputChanged.Connect((changed) => {
			if (
				changed.UserInputType !== Enum.UserInputType.MouseMovement &&
				changed.UserInputType !== Enum.UserInputType.Touch
			) {
				return;
			}
			dragFraction(clampDrag(fractionFromX(changed.Position.X)));
		});
		endConn = UserInputService.InputEnded.Connect((ended) => {
			if (
				ended.UserInputType !== Enum.UserInputType.MouseButton1 &&
				ended.UserInputType !== Enum.UserInputType.Touch
			) {
				return;
			}
			const target = MODES[indexFromFraction(fractionFromX(ended.Position.X))];
			lastPointerEnd = os.clock();
			stopDrag();
			selectMode(target);
		});
	};

	// --- Подписи сегментов ---
	const rateText = (m: AutoMode) => {
		const level = autoLevel() ?? 0;

		if (m === "Free") return `${autoClickRate(level)}/s`;
		if (m === "Fast") return `${math.max(FAST_AUTO_RATE, autoClickRate(level))}/s`;

		return "0/s";
	};

	const nameColor = (m: AutoMode) => {
		if (!isOwned(m)) return Color3.fromRGB(90, 95, 120);
		return mode() === m ? Color3.fromRGB(255, 255, 255) : Color3.fromRGB(145, 150, 175);
	};
	const subColor = (m: AutoMode) => (mode() === m ? Color3.fromRGB(255, 255, 255) : Color3.fromRGB(160, 165, 190));

	const segment = (m: AutoMode, i: number) =>
		create("Frame")({
			Name: `Segment_${m}`,
			Size: UDim2.fromScale(1 / 3, 1),
			Position: UDim2.fromScale(i / 3, 0),
			BackgroundTransparency: 1,
			ZIndex: 2,

			[0]: create("TextLabel")({
				Name: "Name",
				Size: new UDim2(1, 0, 0, 26),
				Position: new UDim2(0, 0, 0, 2),
				BackgroundTransparency: 1,
				Text: MODE_LABELS[m],
				TextSize: 20,
				FontFace: Theme.fonts.display,
				TextColor3: () => nameColor(m),
				TextTransparency: () => labelFade(m),
				ZIndex: 2,

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(20, 20, 30),
					Thickness: 3,
					LineJoinMode: Enum.LineJoinMode.Bevel,
					Transparency: () => labelFade(m),
				}),
			}),
			[1]: create("TextLabel")({
				Name: "Rate",
				Size: new UDim2(1, 0, 0, 14),
				Position: new UDim2(0, 0, 0, 28),
				BackgroundTransparency: 1,
				Text: () => rateText(m),
				TextSize: 14,
				FontFace: Theme.fonts.bold,
				TextColor3: () => subColor(m),
				TextTransparency: () => labelFade(m),
				Visible: () => isOwned(m),
				ZIndex: 2,
			}),
			[2]: create("ImageLabel")({
				Name: "Lock",
				Size: UDim2.fromOffset(14, 14),
				Position: new UDim2(0.5, 0, 0, 29),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundTransparency: 1,
				Image: Assets.lock,
				ImageTransparency: () => math.min(1, 0.15 + labelFade(m)),
				ScaleType: Enum.ScaleType.Fit,
				Visible: () => !isOwned(m),
				ZIndex: 2,
			}),
		});

	track = create("TextButton")({
		Name: "Track",
		Size: UDim2.fromOffset(TRACK_WIDTH, TRACK_HEIGHT),
		Position: new UDim2(0.5, 0, 0, 20),
		AnchorPoint: new Vector2(0.5, 0),
		BackgroundColor3: Color3.fromRGB(18, 20, 32),
		BorderSizePixel: 0,
		ClipsDescendants: true,
		Text: "",
		AutoButtonColor: false,
		ZIndex: 1,

		InputBegan: (input: InputObject) => {
			if (
				input.UserInputType !== Enum.UserInputType.MouseButton1 &&
				input.UserInputType !== Enum.UserInputType.Touch
			) {
				return;
			}
			beginDrag(input);
		},
		InputChanged: (input: InputObject) => {
			if (dragging() || input.UserInputType !== Enum.UserInputType.MouseMovement) return;
			hoverIndex(indexFromFraction(fractionFromX(input.Position.X)));
		},
		Activated: () => {
			// Клик/тап по треку уже обработан перетаскиванием; Activated остаётся для клавиатуры и геймпада
			if (os.clock() - lastPointerEnd < 0.3) return;
			const current = indexOfMode(mode());
			for (let step = 1; step <= 3; step++) {
				const candidate = MODES[(current + step) % 3];
				if (isOwned(candidate)) {
					selectMode(candidate);
					return;
				}
			}
		},
		MouseEnter: () => switchTarget(1.05),
		MouseLeave: () => {
			switchTarget(1);
			hoverIndex(-1);
		},
		MouseButton1Down: () => switchTarget(0.94),
		MouseButton1Up: () => switchTarget(1.05),

		[0]: create("UIScale")({ Scale: switchScale }),
		[1]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		[2]: create("UIStroke")({
			Color: Color3.fromRGB(48, 52, 78),
			Thickness: 2.5,
		}),

		// Нейтральная подсветка сегмента под курсором — без акцентных цветов
		[3]: create("Frame")({
			Name: "HoverHighlight",
			Size: UDim2.fromScale(1 / 3, 1),
			Position: () => new UDim2(hoverIndex() / 3, 0, 0, 0),
			Visible: () => hoverIndex() >= 0 && !dragging(),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BackgroundTransparency: 0.92,
			BorderSizePixel: 0,
			ZIndex: 1,

			[0]: create("UICorner")({ CornerRadius: new UDim(0, 14) }),
		}),

		[4]: create("Frame")({
			Name: "Divider1",
			Size: new UDim2(0, 2, 0.55, 0),
			Position: UDim2.fromScale(1 / 3, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(55, 60, 90),
			BackgroundTransparency: 0.45,
			BorderSizePixel: 0,
			ZIndex: 1,
		}),
		[5]: create("Frame")({
			Name: "Divider2",
			Size: new UDim2(0, 2, 0.55, 0),
			Position: UDim2.fromScale(2 / 3, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(55, 60, 90),
			BackgroundTransparency: 0.45,
			BorderSizePixel: 0,
			ZIndex: 1,
		}),

		[6]: segment("Off", 0),
		[7]: segment("Free", 1),
		[8]: segment("Fast", 2),

		// Кружок с тенью и глянцем
		[9]: create("Frame")({
			Name: "Knob",
			Size: UDim2.fromOffset(40, 40),
			Position: () => new UDim2(knobX(), shakeX() * 2, 0.5, 0),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			ZIndex: 5,

			[0]: create("UIScale")({ Scale: knobScale }),
			[1]: create("Frame")({
				Name: "Shadow",
				Size: UDim2.fromScale(1, 1),
				Position: new UDim2(0, 0, 0, 3),
				BackgroundColor3: Color3.fromRGB(0, 0, 0),
				BackgroundTransparency: 0.55,
				BorderSizePixel: 0,
				ZIndex: 4,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),
			[2]: create("Frame")({
				Name: "Body",
				Size: UDim2.fromScale(1, 1),
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BorderSizePixel: 0,
				ZIndex: 5,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("UIStroke")({
					Color: Color3.fromRGB(12, 14, 24),
					Thickness: 3,
				}),
				[2]: create("UIGradient")({
					Color: () => new ColorSequence(knobColors().top, knobColors().bottom),
					Rotation: 90,
				}),
				// Глянец сверху
				[3]: create("Frame")({
					Name: "Gloss",
					Size: new UDim2(1, -10, 0.4, 0),
					Position: new UDim2(0.5, 0, 0, 3),
					AnchorPoint: new Vector2(0.5, 0),
					BackgroundColor3: Color3.fromRGB(255, 255, 255),
					BackgroundTransparency: 0.5,
					BorderSizePixel: 0,
					ZIndex: 6,

					[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				}),
			}),
		}),
	});

	return create("Frame")({
		Name: "AutoClickerSwitch",
		// Явная ширина по треку: AutomaticSize.X вместе с Title шириной (1, 0) давал
		// циклическую зависимость, из-за которой контейнер раздувался на весь экран
		// и его прозрачная область перекрывала кнопку клика.
		Size: UDim2.fromOffset(TRACK_WIDTH, 68),
		Position: new UDim2(0.5, 0, 1, -10),
		AnchorPoint: new Vector2(0.5, 1),
		BackgroundTransparency: 1,
		// Ловит ввод только трек: прозрачный контейнер иначе съедал бы клики
		Active: false,
		ZIndex: 10,

		[0]: create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, 0, 0, 22),
			BackgroundTransparency: 1,
			Text: "AUTO CLICK",
			TextSize: 20,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			ZIndex: 2,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(20, 20, 30),
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

		[2]: track,
	});
}
