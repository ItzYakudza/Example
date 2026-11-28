import { source, cleanup } from "@rbxts/vide";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PlayerData } from "shared/data/PlayerData";
import { Path } from "shared/utils/Path";

/**
 * Reactive UI store — bridge between PlayerDataController and Vide components.
 *
 * Controllers stay imperative (BindableEvent).
 * UI only reads sources from this store.
 *
 * Call `init()` once from App (inside Vide mount/root scope)
 * so the connection is cleaned up on unmount.
 */
export const PlayerDataStore = (() => {
	const data = source<PlayerData | undefined>(undefined);
	const isReady = source(false);

	let connection: RBXScriptConnection | undefined;

	function syncFromController() {
		const current = PlayerDataController.getData();
		data(current);
		isReady(PlayerDataController.isReady());

		if (current) {
		}
	}

	/**
	 * Subscribe to PlayerDataController.
	 * Must be called inside a Vide stable scope (App / mount).
	 * Safe to call multiple times — only one connection is kept.
	 */
	function init() {
		syncFromController();

		if (connection) {
			return;
		}

		connection = PlayerDataController.onChanged.Event.Connect(() => {
			syncFromController();
		});

		cleanup(() => {
			if (connection) {
				connection.Disconnect();
				connection = undefined;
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

	return {
		data,
		isReady,
		init,
		get,
		/** Force sync without subscribing (useful for tests) */
		sync: syncFromController,
	};
})();
