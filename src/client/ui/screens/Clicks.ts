import { cleanup, create, effect, source, spring } from "@rbxts/vide";
import { Workspace } from "@rbxts/services";
import { ClicksController } from "client/controllers/ClicksController";
import { EventsController } from "client/controllers/EventsController";
import { AutoClickerSwitch } from "client/ui/components/AutoClickerSwitch";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { CLICK_AREA_WIDTH, clickAreaPosition } from "client/ui/utils/ClickAreaPosition";
import { comboBonus, comboCap, comboMultiplier, comboWindow } from "shared/config/ClickBonuses";
import { clickAmount } from "shared/config/Economy";
import { equippedPetMultiplier } from "shared/config/Pets";
import { formatNumber } from "shared/utils/FormatNumber";
import { formatSecMs } from "shared/utils/FormatTime";

/** Нижняя часть: большая кнопка клика по центру, счётчик комбо слева и переключатель автокликера справа. */
export function Clicks() {
	const totalClicks = PlayerDataStore.get<number>(["Clicks"]);
	const cps = source(0);
	const cpsSamples: { At: number; Gain: number }[] = [];
	let lastCpsClicks: number | undefined;
	let cpsStartedAt = os.clock();

	task.spawn(() => {
		while (true) {
			task.wait(0.5);
			const now = os.clock();
			const current = totalClicks();

			if (current === undefined) continue;
			if (lastCpsClicks === undefined || current < lastCpsClicks) {
				lastCpsClicks = current;
				cpsStartedAt = now;
				while (cpsSamples.size() > 0) cpsSamples.remove(0);
				cps(0);
				continue;
			}

			cpsSamples.push({ At: now, Gain: current - lastCpsClicks });
			lastCpsClicks = current;

			let gained = 0;
			while (cpsSamples.size() > 0 && now - cpsSamples[0].At > 5) cpsSamples.remove(0);
			for (const sample of cpsSamples) gained += sample.Gain;

			const elapsed = math.min(5, now - cpsStartedAt);
			cps(elapsed > 0 ? gained / elapsed : 0);
		}
	});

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

		// Среднее количество Clicks, реально начисленное за секунду за последние 5 секунд.
		[4]: create("TextLabel")({
			Name: "AverageCPS",
			Size: UDim2.fromOffset(240, 30),
			Position: new UDim2(0.5, 0, 0, -66),
			AnchorPoint: new Vector2(0.5, 1),
			BackgroundTransparency: 1,
			Text: () => `CPS ${formatNumber(cps(), { decimals: 1 })}`,
			TextSize: 23,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 220, 115),
			ZIndex: 3,
			[0]: create("UIStroke")({
				Color: Color3.fromRGB(35, 25, 55),
				Thickness: 3,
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
				}
			},
			Activated: () => {
				ClicksController.fireClick();
			},
			MouseEnter: () => buttonTarget(1.08),
			MouseLeave: () => buttonTarget(1),
			MouseButton1Up: () => buttonTarget(1.08),
		}),
	});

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
