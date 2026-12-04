import { cleanup, effect, source } from "@rbxts/vide";
import { PlayerStateController } from "client/controllers/PlayerStateController";
import { PlayerState } from "shared/data/PlayerState";

/**
 * Реактивный доступ к состоянию игрока (PlayerState).
 *
 * Состояние — таблица, которую контроллер мутирует на месте, поэтому source сам по себе
 * изменений не заметит: держим счётчик версий и бампаем его на каждое событие.
 * Вызывать init() один раз внутри Vide-скоупа (App), чтобы подписка снялась при размонтировании.
 */
export const PlayerStateStore = (() => {
	const version = source(0);
	let disconnect: (() => void) | undefined;

	function init() {
		if (disconnect) return;

		disconnect = PlayerStateController.onChanged.connect(() => {
			version(version() + 1);
		});

		effect(() => {
			cleanup(() => {
				disconnect?.();
				disconnect = undefined;
			});
		});
	}

	/** Читает поле состояния и подписывается на любые изменения состояния. */
	function get<T>(key: keyof PlayerState): () => T | undefined {
		return () => {
			version();
			const state = PlayerStateController.getState();
			if (state === undefined) return undefined;
			return (state as unknown as Record<string, T>)[key as string];
		};
	}

	return { init, get };
})();
