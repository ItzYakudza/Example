/** Audio assets use separate SoundGroups for independent SFX and music volume. */
export const SOUND_DEFINITIONS = {
	UI_CLICK: { id: 125174636511576, volume: 0.55, playbackSpeed: 1.04, pitchVariance: 0.025, cooldown: 0.015 },
	MAIN_CLICK: { id: 112838273029936, volume: 0.72, playbackSpeed: 1, pitchVariance: 0.035, cooldown: 0.015 },
	WINDOW_OPEN: { id: 75594522122990, volume: 0.68, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.04 },
	WINDOW_CLOSE: { id: 119749910577397, volume: 0.60, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.04 },
	EGG_WOBBLE: { id: 105905924925172, volume: 0.68, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.04 },
	EGG_CRACK: { id: 77581214233245, volume: 0.78, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.04 },
	PET_REVEAL: { id: 131543880332220, volume: 0.70, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.04 },
	RARE_PET_REVEAL: { id: 123263050313838, volume: 0.88, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.06 },
	ERROR: { id: 84114944429482, volume: 0.62, playbackSpeed: 1, pitchVariance: 0, cooldown: 0.06 },
} as const;

/** A separate looping track, played after its audio asset has preloaded. */
export const MUSIC_DEFINITION = {
	id: 139868875996381,
	volume: 0.20,
} as const;

export type SoundName = keyof typeof SOUND_DEFINITIONS;
