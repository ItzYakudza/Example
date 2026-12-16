/**
 * Replace each 0 with the Roblox audio asset ID after uploading the WAV files.
 * SFX and background music use separate SoundGroups and volume controls.
 */
export const SOUND_DEFINITIONS = {
	UI_CLICK: { id: 0, volume: 0.28, playbackSpeed: 1.04, pitchVariance: 0.025, cooldown: 0.045 },
	MAIN_CLICK: { id: 0, volume: 0.42, playbackSpeed: 1, pitchVariance: 0.035, cooldown: 0.045 },
	WINDOW_OPEN: { id: 0, volume: 0.42, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.08 },
	WINDOW_CLOSE: { id: 0, volume: 0.34, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.08 },
	EGG_WOBBLE: { id: 0, volume: 0.55, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.08 },
	EGG_CRACK: { id: 0, volume: 0.68, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.08 },
	PET_REVEAL: { id: 0, volume: 0.58, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.08 },
	RARE_PET_REVEAL: { id: 0, volume: 0.78, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.12 },
	ERROR: { id: 0, volume: 0.36, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.12 },
} as const;

/** A separate looping track, played by SoundController.Start(). */
export const MUSIC_DEFINITION = {
	id: 0,
	volume: 0.24,
} as const;

export type SoundName = keyof typeof SOUND_DEFINITIONS;
