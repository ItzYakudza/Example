import { RunService } from "@rbxts/services";


/** Скорость сходимости: больше значение → быстрее. 9 ≈ 95% пути за ~0.45с. */
const DEFAULT_OMEGA = 9;
/** Защита от больших dt (сворачивание окна, лаг): иначе пружина "перелетает". */
const MAX_DT = 0.1;

export interface NumberCounter {
	/** Новая цель. instant=true: показать сразу без анимации (снимок данных, первая загрузка). */
	set(target: number, instant?: boolean): void;
	/** Текущее показываемое значение (до округления). */
	get(): number;
	/** Остановить анимацию и отписаться. */
	destroy(): void;
}

/**
 * Счётчик на критически затухающей пружине.
 *
 * В отличие от tween "из старого в новое за N секунд":
 *  - новая цель во время анимации НЕ перезапускает её: значение и скорость сохраняются,
 *    число не дёргается назад при частых кликах и плавно догоняет движущуюся цель;
 *  - время анимации не нужно подбирать: большие и малые скачки сходятся за одно и то же время;
 *  - Heartbeat подключён только пока число движется.
 */
export function createCounter(
	initial: number,
	onUpdate: (value: number) => void,
	omega: number = DEFAULT_OMEGA,
): NumberCounter {
	let value = initial;
	let velocity = 0;
    let epsilon = 0.5;
	let target = initial;
	let lastShown = initial;
	let conn: RBXScriptConnection | undefined;

	const show = () => {
		const rounded = math.floor(value + 0.5);
		if (rounded !== lastShown) {
			lastShown = rounded;
			onUpdate(rounded);
		}
	};

	const stop = () => {
		conn?.Disconnect();
		conn = undefined;
	};

	const step = (rawDt: number) => {
		const dt = math.min(rawDt, MAX_DT);
		const offset = value - target;

		// Точное решение для критического затухания: устойчиво при любом dt
		const decay = math.exp(-omega * dt);
		const carry = velocity + omega * offset;
		value = target + (offset + carry * dt) * decay;
		velocity = (velocity - omega * carry * dt) * decay;

		if (math.abs(value - target) < epsilon && math.abs(velocity) < epsilon * 5) {
			value = target;
			velocity = 0;
			show();
			stop();
			return;
		}

		show();
	};

	return {
		set(newTarget, instant) {
            epsilon = math.max(0.5, math.max(math.abs(value), math.abs(newTarget)) * 1e-5,);
            target = newTarget;

			if (instant === true || value === target) {
				value = target;
				velocity = 0;
				stop();
				lastShown = math.floor(value + 0.5) - 1; // гарантируем onUpdate с актуальным значением
				show();
				return;
			}

			if (conn === undefined) {
				conn = RunService.Heartbeat.Connect(step);
			}
		},

		get() {
			return value;
		},

		destroy() {
			stop();
		},
	};
}
