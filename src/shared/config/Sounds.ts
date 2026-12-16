/**
 * Replace each 0 with the Roblox audio asset ID after uploading the WAV files.
 * SFX and background music use separate SoundGroups and volume controls.
 */
export const SOUND_DEFINITIONS = {
	UI_CLICK: { id: 125174636511576, volume: 0.23, playbackSpeed: 1.04, pitchVariance: 0.025, cooldown: 0.045 },
	MAIN_CLICK: { id: 112838273029936, volume: 0.34, playbackSpeed: 1, pitchVariance: 0.035, cooldown: 0.045 },
	WINDOW_OPEN: { id: 75594522122990, volume: 0.34, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.08 },
	WINDOW_CLOSE: { id: 119749910577397, volume: 0.28, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.08 },
	EGG_WOBBLE: { id: 105905924925172, volume: 0.43, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.08 },
	EGG_CRACK: { id: 77581214233245, volume: 0.48, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.08 },
	PET_REVEAL: { id: 131543880332220, volume: 0.45, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.08 },
	RARE_PET_REVEAL: { id: 123263050313838, volume: 0.58, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.12 },
	ERROR: { id: 84114944429482, volume: 0.29, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.12 },
} as const;

/** A separate looping track, played by SoundController.Start(). */
export const MUSIC_DEFINITION = {
	id: 139868875996381,
	volume: 0.20,
} as const;

export type SoundName = keyof typeof SOUND_DEFINITIONS;
