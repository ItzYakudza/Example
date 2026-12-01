import { source, cleanup, effect } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PlayerData } from "shared/data/PlayerData";
import { deepCopy } from "shared/utils/DeepCopy";
import { Path } from "shared/utils/Path";

/**
 * Reactive UI store — bridge between PlayerDataController and Vide components.
 *
 * Controllers stay imperative (Signal).
 * UI only reads sources from this store.
 *
 * Call `init()` once from App (inside Vide mount/root scope)
 * so the connection is cleaned up on unmount.
 */
export const PlayerDataStore = (() => {
	const data = source<PlayerData | undefined>(undefined);
	const isReady = source(false);

	let disconnect: (() => void) | undefined;

	function syncFromController() {
		const current = PlayerDataController.getData();
		// Контроллер меняет свою таблицу на месте, а source оповещает подписчиков только при смене значения.
		// Поэтому кладём копию: новая таблица, значит подписчики (в том числе get) перечитают данные.
		data(current !== undefined ? deepCopy(current) : undefined);
		isReady(PlayerDataController.isReady());
	}

	/**
	 * Subscribe to PlayerDataController.
	 * Must be called inside a Vide stable scope (App / mount).
	 * Safe to call multiple times — only one connection is kept.
	 */
	function init() {
		syncFromController();

		if (disconnect) {
			return;
		}

		disconnect = PlayerDataController.onChanged.connect(() => {
			syncFromController();
		});

		cleanup(() => {
			if (disconnect) {
				disconnect();
				disconnect = undefined;
			}
		});
	}

	/**
	 * Reactive path reader. Returns a function usable as a Vide source.
	 */
	function get<T>(path: Path): () => T | undefined {
		return () => {
			const d = data();
			if (!d) return undefined;

			let current: unknown = d;
			for (const key of path) {
				if (!typeIs(current, "table")) return undefined;
				current = (current as Record<string | number, unknown>)[key];
			}
			return current as T;
		};
	}

	/**
	 * То же, что get, но обновляется только пока visible() == true.
	 * Закрытое окно не пересчитывает свои тексты и полоски при каждом изменении данных.
	 * В момент открытия значение перечитывается сразу, поэтому окно всегда открывается актуальным.
	 */
	function getWhen<T>(visible: () => boolean, path: Path): () => T | undefined {
		const live = get<T>(path);
		const cache = source<T | undefined>(undefined);

		// Пока окно скрыто, эффект читает только visible(): на данные он не подписан и не просыпается
		effect(() => {
			if (visible()) cache(live());
		});

		return cache;
	}

	/** Все данные игрока, обновляемые только пока visible() == true (см. getWhen). */
	function dataWhen(visible: () => boolean): () => PlayerData | undefined {
		const cache = source<PlayerData | undefined>(undefined);

		effect(() => {
			if (visible()) cache(data());
		});

		return cache;
	}

	return {
		data,
		getWhen,
		dataWhen,
		isReady,
		init,
		get,
		/** Force sync without subscribing (useful for tests) */
		sync: syncFromController,
	};
})();
