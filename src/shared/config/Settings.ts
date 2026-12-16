import type { PetRarity } from "shared/config/PetCatalog";

export type KeepRarity = "All" | PetRarity;
export type GraphicsMode = "Low" | "High";

export interface PlayerSettings {
	SoundsEnabled: boolean;
	SfxVolume: number;
	MusicVolume: number;
	KeepRarity: KeepRarity;
	GraphicsMode: GraphicsMode;
}

export const DEFAULT_PLAYER_SETTINGS: PlayerSettings = {
	SoundsEnabled: true,
	SfxVolume: 0.8,
	MusicVolume: 0.2,
	KeepRarity: "All",
	GraphicsMode: "High",
};
