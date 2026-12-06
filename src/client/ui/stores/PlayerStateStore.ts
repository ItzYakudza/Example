import { cleanup, effect, source, Source } from "@rbxts/vide";
import { PlayerStateController } from "client/controllers/PlayerStateController";
import { PlayerState } from "shared/data/PlayerState";
import { StateAction } from "shared/network/Actions";
import { createVersionTracker } from "./VersionTracker";

/**
 * Реактивный доступ к состоянию игрока (PlayerState).
 *
 * Состояние — таблица, которую контроллер мутирует на месте, поэтому сам source
 * изменения не заметит. Держим счётчик версий на каждое поле: изменился ComboCount —
 * просыпаются только те, кто его читает, а не весь интерфейс.
 *
 * Вызывать init() один раз внутри Vide-скоупа (App), чтобы подписка снялась при размонтировании.
 */
export const PlayerStateStore = (() => {
	const versions = createVersionTracker();
	let disconnect: (() => void) | undefined;


	function init() {
		if (disconnect) return;

		disconnect = PlayerStateController.onChanged.connect((_state, action: StateAction) => {
			if (action.Type === "Init") {
				// Полный снимок: будим всех
				versions.bumpAll();
				versions.bumpAny();
				return;
			}

			const key = action.Path[0];
			if (typeIs(key, "string")) {
				versions.bump(key);
			}
			versions.bumpAny();
		});

		effect(() => {
			cleanup(() => {
				disconnect?.();
				disconnect = undefined;
			});
		});
	}

	/** Читает поле состояния и подписывается только на изменения этого поля. */
	function get<T>(key: keyof PlayerState): () => T | undefined {
		const versionKey = key as string;
		return () => {
			versions.read(versionKey);
			const state = PlayerStateController.getState();
			if (state === undefined) return undefined;
			return (state as unknown as Record<string, T>)[key as string];
		};
	}

	return { init, get };
})();
