import { cleanup, effect, source, Source } from "@rbxts/vide";
import { PlayerStateController } from "client/controllers/PlayerStateController";
import { PlayerState } from "shared/data/PlayerState";
import { StateAction } from "shared/network/Actions";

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
	const versions = new Map<string, Source<number>>();
	const anyVersion = source(0);
	let disconnect: (() => void) | undefined;

	function versionOf(key: string) {
		let v = versions.get(key);
		if (v === undefined) {
			v = source(0);
			versions.set(key, v);
		}
		return v;
	}

	function init() {
		if (disconnect) return;

		disconnect = PlayerStateController.onChanged.connect((_state, action: StateAction) => {
			if (action.Type === "Init") {
				// Полный снимок: будим всех
				for (const [, v] of versions) v(v() + 1);
				anyVersion(anyVersion() + 1);
				return;
			}

			const key = action.Path[0];
			if (typeIs(key, "string")) {
				const v = versionOf(key);
				v(v() + 1);
			}
			anyVersion(anyVersion() + 1);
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
		const version = versionOf(key as string);
		return () => {
			version();
			const state = PlayerStateController.getState();
			if (state === undefined) return undefined;
			return (state as unknown as Record<string, T>)[key as string];
		};
	}

	return { init, get };
})();
