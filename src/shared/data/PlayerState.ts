// shared/data/PlayerState.ts
export interface PlayerState {
    ComboExpiresAt: number;
}

export const DEFAULT_PLAYER_STATE: PlayerState = {
    ComboExpiresAt: 0
};