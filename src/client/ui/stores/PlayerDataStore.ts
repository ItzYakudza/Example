import { source, cleanup, effect, Source } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PlayerData } from "shared/data/PlayerData";
import { deepCopy } from "shared/utils/DeepCopy";
import { getFromPath, Path } from "shared/utils/Path";

/**
 * Reactive UI store — bridge between PlayerDataController and Vide components.
 *
 * Данные не копируются целиком на каждое изменение. У каждого верхнеуровневого ключа
 * (Clicks, Gems, Upgrades, …) свой счётчик версий: изменился Clicks — проснулись только
 * те, кто читает Clicks. Значения читаются прямо из таблицы контроллера.
 *
 * Для таблиц (`get`/`getWhen` с путём вроде ["Upgrades"]) возвращается глубокая копия:
 * контроллер мутирует свою таблицу на месте, поэтому без копии подписчик получил бы ту же
 * ссылку и Vide не увидел бы изменения.
 *
 * `init()` вызывается один раз из App (внутри Vide-скоупа), чтобы подписка снялась при
 * размонтировании. Повторные вызовы безопасны.
 */
export const PlayerDataStore = (() => {
	const isReady = source(false);

	// Версия на каждый верхнеуровневый ключ; создаётся при первом чтении или изменении
	const versions = new Map<string, Source<number>>();
	// Версия на точный путь: {"Upgrades.AutoClicker"} — чтобы правка одного апгрейда
	// не будила всех, кто читает весь блок Upgrades
	const pathVersions = new Map<string, Source<number>>();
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

	function pathVersionOf(pathKey: string) {
		let v = pathVersions.get(pathKey);
		if (v === undefined) {
			v = source(0);
			pathVersions.set(pathKey, v);
		}
		return v;
	}

	/** Ключ пути: "Upgrades/AutoClicker". Числовые индексы тоже подходят. */
	function keyOfPath(path: Path): string {
		const parts: string[] = [];
		for (const part of path) parts.push(tostring(part));
		return parts.join("/");
	}

	function bump(key: string) {
		const v = versionOf(key);
		v(v() + 1);
	}

	function bumpPath(path: Path) {
		const v = pathVersionOf(keyOfPath(path));
		v(v() + 1);
	}

	let disconnect: (() => void) | undefined;

	/**
	 * Подписка на PlayerDataController.
	 * Вызывать внутри Vide-скоупа (App / mount). Повторные вызовы ничего не ломают.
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
				for (const [, v] of versions) v(v() + 1);
				for (const [, v] of pathVersions) v(v() + 1);
				anyVersion(anyVersion() + 1);
				return;
			}

			const path = action.Path;
			const key = path[0];

			// Кто читает весь блок — тот обязан пересчитаться при любом изменении внутри
			if (typeIs(key, "string")) bump(key);

			if (path.size() === 1) {
				// Блок заменили целиком: задеть могли любое поле
				for (const [, v] of pathVersions) v(v() + 1);
			} else {
				// Изменилось одно поле: точечные подписчики просыпаются только на него
				bumpPath(path);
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

	/**
	 * Reactive path reader. Возвращает функцию, пригодную как Vide-источник.
	 *
	 * Подписка идёт по всему пути: `["Upgrades", "AutoClicker"]` просыпается только когда
	 * меняется именно этот апгрейд, а не любой другой. Значения-таблицы копируются глубоко,
	 * иначе Vide не заметит мутацию.
	 */
	function get<T>(path: Path): () => T | undefined {
		const key = path[0];
		const rootVersion = typeIs(key, "string") ? versionOf(key) : anyVersion;
		const leafVersion = path.size() > 1 ? pathVersionOf(keyOfPath(path)) : undefined;

		return () => {
			// Вложенный путь слушает только свою версию: иначе правка любого поля блока
			// будила бы всех его читателей, и точечные подписки не давали бы выигрыша
			if (leafVersion !== undefined) leafVersion();
			else rootVersion();

			const value = getFromPath<T>(PlayerDataController.getData(), path);
			return typeIs(value, "table") ? deepCopy(value) : value;
		};
	}

	/**
	 * То же, что get, но обновляется только пока visible() == true.
	 * Закрытое окно не пересчитывает свои тексты и полоски при каждом изменении данных.
	 * В момент открытия значение перечитывается сразу, поэтому окно открывается актуальным.
	 */
	function getWhen<T>(visible: () => boolean, path: Path): () => T | undefined {
		const live = get<T>(path);
		const cache = source<T | undefined>(undefined);

		// Пока окно скрыто, эффект читает только visible(): на данные он не подписан
		effect(() => {
			if (visible()) cache(live());
		});

		return cache;
	}

	/**
	 * Узкая выборка: подписывается только на конкретный путь и пересчитывает `pick`
	 * при его изменении. Для панели достижений это дешевле, чем копировать всю таблицу.
	 *
	 * Если передан `visible`, выборка не считается, пока окно закрыто (как getWhen).
	 */
	function pickFrom<T>(path: Path, pick: (data: PlayerData) => T, visible?: () => boolean): () => T | undefined {
		const reader = get<unknown>(path);
		const cache = source<T | undefined>(undefined);

		if (visible !== undefined) {
			effect(() => {
				if (!visible()) return;
				reader();
				const data = PlayerDataController.getData();
				if (data !== undefined) cache(pick(data));
			});
			return cache;
		}

		return () => {
			reader();
			const data = PlayerDataController.getData();
			if (data === undefined) return undefined;
			return pick(data);
		};
	}

	/** Все данные игрока, обновляемые только пока visible() == true (см. getWhen). */
	function dataWhen(visible: () => boolean): () => PlayerData | undefined {
		const cache = source<PlayerData | undefined>(undefined);

		effect(() => {
			if (!visible()) return;
			anyVersion();
			const data = PlayerDataController.getData();
			cache(data === undefined ? undefined : deepCopy(data));
		});

		return cache;
	}

	return {
		getWhen,
		dataWhen,
		pickFrom,
		isReady,
		init,
		get,
	};
})();
