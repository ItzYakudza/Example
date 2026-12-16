import type { PetRarity } from "shared/config/PetCatalog";

export const GRAPHICS_MODES = ["High", "Low"] as const;
export type GraphicsMode = (typeof GRAPHICS_MODES)[number];
export type KeepRarity = "All" | PetRarity;

export function isGraphicsMode(value: unknown): value is GraphicsMode {
	return typeIs(value, "string") && GRAPHICS_MODES.includes(value as GraphicsMode);
}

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
