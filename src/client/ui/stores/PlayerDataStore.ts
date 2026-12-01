import { source, cleanup, effect, Source } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PlayerData } from "shared/data/PlayerData";
import { getFromPath, Path } from "shared/utils/Path";

/**
 * Reactive UI store — bridge between PlayerDataController and Vide components.
 *
 * Данные НЕ копируются целиком на каждое изменение. Для каждого верхнеуровневого ключа
 * (Clicks, Gems, Upgrades, …) есть свой счётчик версий: изменился Clicks, проснулись только те,
 * кто читает Clicks. Значения читаются прямо из таблицы контроллера.
 *
 * Call `init()` once from App (inside Vide mount/root scope)
 * so the connection is cleaned up on unmount.
 */
export const PlayerDataStore = (() => {
	const isReady = source(false);

	// Версия на каждый верхнеуровневый ключ; создаётся при первом чтении или изменении
	const versions = new Map<string, Source<number>>();
	// Общая версия: для тех, кому нужны все данные сразу
	const anyVersion = source(0);

	function versionOf(key: string) {
		let v = versions.get(key);
		if (v === undefined) {
			v = source(0);
			versions.set(key, v);
		}
		return v;
	}

	function bump(key: string) {
		const v = versionOf(key);
		v(v() + 1);
	}

	let disconnect: (() => void) | undefined;

	/**
	 * Subscribe to PlayerDataController.
	 * Must be called inside a Vide stable scope (App / mount).
	 * Safe to call multiple times — only one connection is kept.
	 */
	function init() {
		isReady(PlayerDataController.isReady());

		if (disconnect) {
			return;
		}

		disconnect = PlayerDataController.onChanged.connect((_data, action) => {
			isReady(PlayerDataController.isReady());

			if (action.Type === "Init") {
				// Полный снимок: будим всех
				for (const [key] of versions) bump(key);
			} else {
				const key = action.Path[0];
				if (typeIs(key, "string")) bump(key);
			}
			anyVersion(anyVersion() + 1);
		});

		cleanup(() => {
			if (disconnect) {
				disconnect();
				disconnect = undefined;
			}
		});
	}

	/** Копия таблицы на один уровень вглубь: source оповещает подписчиков, только если значение (ссылка) сменилось. */
	function snapshot<T>(value: T): T {
		if (!typeIs(value, "table")) return value;
		const copy = table.clone(value as unknown as object) as Record<string, unknown>;
		for (const [k, inner] of pairs(copy)) {
			if (typeIs(inner, "table")) copy[k as string] = table.clone(inner as object);
		}
		return copy as unknown as T;
	}

	/**
	 * Reactive path reader. Returns a function usable as a Vide source.
	 * Подписывается только на верхнеуровневый ключ пути: остальные изменения его не будят.
	 */
	function get<T>(path: Path): () => T | undefined {
		const key = path[0];
		const version = typeIs(key, "string") ? versionOf(key) : anyVersion;
		return () => {
			version();
			return getFromPath<T>(PlayerDataController.getData(), path);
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
			if (visible()) cache(snapshot(live()));
		});

		return cache;
	}

	/** Все данные игрока, обновляемые только пока visible() == true (см. getWhen). */
	function dataWhen(visible: () => boolean): () => PlayerData | undefined {
		const cache = source<PlayerData | undefined>(undefined);

		effect(() => {
			if (!visible()) return;
			anyVersion();
			cache(snapshot(PlayerDataController.getData()));
		});

		return cache;
	}

	return {
		getWhen,
		dataWhen,
		isReady,
		init,
		get,
	};
})();
