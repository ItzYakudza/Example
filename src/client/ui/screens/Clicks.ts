import { cleanup, create, effect, source, spring } from "@rbxts/vide";
import { UserInputService, Workspace } from "@rbxts/services";
import { ClicksController } from "client/controllers/ClicksController";
import { EventsController } from "client/controllers/EventsController";
import { AutoClickerSwitch } from "client/ui/components/AutoClickerSwitch";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import {
	beginClickAreaDrag,
	CLICK_AREA_WIDTH,
	clickAreaPosition,
	clickAreaStart,
	endClickAreaDrag,
	updateClickAreaDrag,
} from "client/ui/utils/ClickAreaPosition";
import { comboBonus, comboCap, comboMultiplier, comboWindow } from "shared/config/ClickBonuses";
import { clickAmount } from "shared/config/Economy";
import { equippedPetMultiplier } from "shared/config/Pets";
import { formatNumber } from "shared/utils/FormatNumber";
import { formatSecMs } from "shared/utils/FormatTime";

/** Дальше этого движения (в пикселях) нажатие считается перетаскиванием, а не кликом. */
const DRAG_THRESHOLD = 8;

/** Нижняя часть: большая кнопка клика по центру, счётчик комбо слева и переключатель автокликера справа. */
export function Clicks() {
	// Нажатие и наведение
	const buttonTarget = source(1);
	const [buttonScale] = spring(buttonTarget, 0.1, 0.6);

	// Базовая сила клика и питомцы нужны для подписи над кнопкой.
	const rebirths = PlayerDataStore.get<number>(["Rebirths"]);
	const clickPowerLevel = PlayerDataStore.get<number>(["Upgrades", "ClickPower"]);
	const pets = PlayerDataStore.get<Parameters<typeof equippedPetMultiplier>[0]>(["Pets"]);

	// Множитель глобального события синхронизируется с тем же событием, которое показывает EventBanner.
	const initialEvent = EventsController.getEvent();
	const eventMultiplier = source(initialEvent?.Multiplier ?? 1);
	const eventEndsAt = source(initialEvent?.EndsAt ?? 0);
	const disconnectGlobalEvent = EventsController.onGlobalEvent.connect((state) => {
		eventMultiplier(state?.Multiplier ?? 1);
		eventEndsAt(state?.EndsAt ?? 0);
	});
	cleanup(disconnectGlobalEvent);

	// Комбо рисуем строго по состоянию сервера: он считает серию и присылает
	// ComboCount + ComboExpiresAt. Локального счёта больше нет, поэтому экран
	// не может разойтись с тем, что сервер реально платит.
	const combo = PlayerStateStore.get<number>("ComboCount");
	const comboExpiresAt = PlayerStateStore.get<number>("ComboExpiresAt");

	// Окно, потолок и прибавка зависят от апгрейдов — только для подписи множителя
	const keeperLevel = PlayerDataStore.get<number>(["Upgrades", "ComboKeeper"]);
	const speedLevel = PlayerDataStore.get<number>(["Upgrades", "ComboSpeed"]);
	const powerLevel = PlayerDataStore.get<number>(["Upgrades", "ComboPower"]);
	const window = () => comboWindow(keeperLevel() ?? 0);
	const cap = () => comboCap(speedLevel() ?? 0);
	const bonus = () => comboBonus(powerLevel() ?? 0);
	const multiplier = (count: number) => comboMultiplier(count, bonus(), cap());

	// Локальный «тик» раз в 0.1 с: по нему пересчитывается оставшееся время,
	// сами данные приходят с сервера
	const tick = source(0);
	task.spawn(() => {
		while (true) {
			task.wait(0.1);
			tick(tick() + 1);
		}
	});

	/**
	 * Сколько секунд осталось серии. Дедлайн приходит в серверном времени,
	 * а GetServerTimeNow() синхронизирован между сервером и клиентом.
	 */
	const comboTimeLeft = () => {
		tick();
		const expiresAt = comboExpiresAt() ?? 0;
		if (expiresAt <= 0) return 0;
		return math.max(0, expiresAt - Workspace.GetServerTimeNow());
	};

	/** Комбо перестаёт влиять на подпись сразу после истечения дедлайна. */
	const liveCombo = () => (comboTimeLeft() > 0 ? (combo() ?? 0) : 0);

	/**
	 * Предварительная награда за обычный клик.
	 * Повторяет серверную формулу, но намеренно не включает критический множитель.
	 */
	const displayedClickAmount = () => {
		tick();
		const globalMultiplier = eventEndsAt() > os.clock() ? eventMultiplier() : 1;
		return (
			clickAmount(rebirths() ?? 0, clickPowerLevel() ?? 0) *
			equippedPetMultiplier(pets() ?? []) *
			globalMultiplier *
			multiplier(liveCombo())
		);
	};

	// Анимация всплеска на каждом новом клике серии
	const comboTarget = source(1);
	const [comboScale] = spring(comboTarget, 0.1, 0.5);
	let lastSeenCombo = 0;
	effect(() => {
		const count = liveCombo();
		if (count > lastSeenCombo) {
			comboTarget(1.18);
			task.delay(0.07, () => comboTarget(1));
		}
		lastSeenCombo = count;
	});

	const comboFraction = () => math.clamp(liveCombo() / cap(), 0, 1);

	// --- Перетаскивание кнопки клика ---
	// Кнопку можно утащить в сторону: сама кнопка и «+N»/«CRIT!» летят из одной точки.
	const movedWhilePressed = source(false);
	let clickArea: Frame | undefined;
	/** Во сколько раз интерфейс растянут относительно дизайна — по зоне клика это видно. */
	const uiScale = () => math.max((clickArea?.AbsoluteSize.X ?? CLICK_AREA_WIDTH) / CLICK_AREA_WIDTH, 0.01);

	let dragMoveConn: RBXScriptConnection | undefined;
	let dragEndConn: RBXScriptConnection | undefined;
	const stopButtonDrag = () => {
		dragMoveConn?.Disconnect();
		dragEndConn?.Disconnect();
		dragMoveConn = undefined;
		dragEndConn = undefined;
		endClickAreaDrag();
	};

	const beginButtonDrag = (input: InputObject) => {
		movedWhilePressed(false);
		beginClickAreaDrag(input);

		dragMoveConn = UserInputService.InputChanged.Connect((changed) => {
			if (
				changed.UserInputType !== Enum.UserInputType.MouseMovement &&
				changed.UserInputType !== Enum.UserInputType.Touch
			) {
				return;
			}
			// Дрожание руки в пару пикселей — это ещё клик: тащим только после порога.
			const start = clickAreaStart();
			if (start !== undefined) {
				const dx = changed.Position.X - start.X;
				const dy = changed.Position.Y - start.Y;
				if (dx * dx + dy * dy < DRAG_THRESHOLD * DRAG_THRESHOLD) return;
			}
			movedWhilePressed(true);
			updateClickAreaDrag(changed, uiScale());
		});
		dragEndConn = UserInputService.InputEnded.Connect((ended) => {
			if (
				ended.UserInputType !== Enum.UserInputType.MouseButton1 &&
				ended.UserInputType !== Enum.UserInputType.Touch
			) {
				return;
			}
			stopButtonDrag();
			// Activated приходит в том же кадре после InputEnded — сбрасываем флаг в следующем.
			inputReleased();
		});
	};

	/**
	 * Отпустили кнопку: разрешаем клики снова, но только в следующем кадре —
	 * Activated прилетает после InputEnded в том же кадре и должен успеть увидеть флаг.
	 */
	const inputReleased = () =>
		task.defer(() => {
			movedWhilePressed(false);
		});

	// Соединения живут ровно столько же, сколько экран
	cleanup(stopButtonDrag);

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

			// Зажали кнопку и повели — она едет за курсором/пальцем
			InputBegan: (input: InputObject) => {
				if (
					input.UserInputType !== Enum.UserInputType.MouseButton1 &&
					input.UserInputType !== Enum.UserInputType.Touch
				) {
					return;
				}
				buttonTarget(0.9);
				beginButtonDrag(input);
			},
			Activated: () => {
				// Если кнопку тащили, отпускание не должно засчитываться как клик.
				if (movedWhilePressed()) return;
				ClicksController.fireClick();
			},
			MouseEnter: () => buttonTarget(1.08),
			MouseLeave: () => buttonTarget(1),
			MouseButton1Up: () => {
				buttonTarget(1.08);
				stopButtonDrag();
			},
		}),
	});

	clickArea = clickAreaFrame;

	const comboFrame = create("Frame")({
		Name: "Combo",
		Size: UDim2.fromOffset(340, 64),
		Position: new UDim2(0.5, -150, 1, -110),
		AnchorPoint: new Vector2(1, 0.5),
		BackgroundTransparency: 1,
		Visible: () => liveCombo() >= 2,

		[0]: create("UIScale")({ Scale: comboScale }),
		[1]: create("TextLabel")({
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Text: () => `COMBO x${string.format("%.2f", multiplier(liveCombo()))}`,
			TextSize: 40,
			FontFace: Theme.fonts.display,
			TextColor3: () =>
				Color3.fromRGB(255, math.floor(240 - 170 * comboFraction()), math.floor(120 - 90 * comboFraction())),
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

			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),

			[1]: create("Frame")({
				Name: "Fill",
				Size: () => UDim2.fromScale(math.clamp(comboTimeLeft() / window(), 0, 1), 1),
				BackgroundColor3: () =>
					Color3.fromRGB(
						255,
						255 - 190 * (1 - comboTimeLeft() / window()),
						255 - 255 * (1 - comboTimeLeft() / window()),
					),
				BorderSizePixel: 0,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),
		}),
	});

	return create("Frame")({
		Name: "Clicks",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,

		// Прозрачная кнопка под остальным интерфейсом: клик по свободному месту экрана
		// засчитывается, а ClickButton выше неё продолжает обрабатывать свой Activated.
		[0]: create("TextButton")({
			Name: "ScreenClickArea",
			Size: UDim2.fromScale(1, 1),
			Position: UDim2.fromScale(0, 0),
			BackgroundTransparency: 1,
			Text: "",
			AutoButtonColor: false,
			Active: true,
			ZIndex: 0,
			Activated: () => ClicksController.fireClick(),
		}),
		[1]: clickAreaFrame,
		[2]: AutoClickerSwitch(),
		[3]: comboFrame,
	});
}
