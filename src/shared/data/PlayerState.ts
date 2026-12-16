/** Per-session state shared by the server and owning client. Never persisted. */
export interface PlayerState {
	AutoOpen: boolean;
}

export const DEFAULT_PLAYER_STATE: PlayerState = {
	AutoOpen: false,
};
