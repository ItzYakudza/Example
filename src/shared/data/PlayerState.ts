export interface PlayerState {
	/** Сколько кликов в текущей серии комбо. 0 — серии нет. */
	ComboCount: number;
	/**
	 * Когда серия сгорит, в серверном времени (Workspace:GetServerTimeNow()).
	 * Оно синхронизировано между сервером и клиентом, поэтому клиент считает
	 * оставшееся время плавно, без округления до целых секунд.
	 * 0 — серии нет.
	 */
	ComboExpiresAt: number;
}

export const DEFAULT_PLAYER_STATE: PlayerState = {
	ComboCount: 0,
	ComboExpiresAt: 0,
};
