import { PetRarity, PetVariant, rarityRank } from "shared/config/Pets";

/**
 * Tuning for the egg hatching experience (prompt, panel and reveal animation).
 * Everything the UI and animation read lives here so it can be adjusted without touching code.
 */

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
/** Counts offered by the hatch panel, left to right. Every entry must also exist in HATCH_COUNTS (server validation). */
export const HATCH_PANEL_COUNTS = [1, 3, 8] as const;
/** Opens and closes the hatch panel while standing next to an egg. */
export const HATCH_PANEL_KEY = Enum.KeyCode.E;
/** Shortcuts while the panel is open. Entry i hatches HATCH_PANEL_COUNTS[i]; keep both lists the same length. */
export const HATCH_COUNT_KEYS: readonly Enum.KeyCode[] = [Enum.KeyCode.One, Enum.KeyCode.Two, Enum.KeyCode.Three];
/** Arms or disarms auto hatch while the panel is open. */
export const HATCH_AUTO_KEY = Enum.KeyCode.T;
/** Skips the reveal animation (clicking anywhere or pressing HATCH_PANEL_KEY also skips). */
export const HATCH_SKIP_KEY = Enum.KeyCode.Space;

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------
export const HATCH_TEXT = {
	Prompt: "OPEN",
	Auto: "AUTO",
	On: "ON",
	Off: "OFF",
	Close: "X",
	New: "NEW!",
	SkipHint: "CLICK ANYWHERE TO SKIP",
	StopAuto: "STOP AUTO",
	NeedSlots: "NEED FREE SLOTS",
	Clicks: "CLICKS",
	Opening: "OPENING...",
	Full: "PET INVENTORY FULL",
	NotEnough: "NOT ENOUGH CLICKS",
	Choose: "CHOOSE HOW MANY EGGS TO OPEN",
	AutoArmed: "AUTO ARMED: HATCH ONCE TO START",
} as const;

// ---------------------------------------------------------------------------
// Timing (seconds)
// ---------------------------------------------------------------------------
export interface HatchTiming {
	/** Eggs fly in and scale up. */
	Entrance: number;
	/** Eggs shake harder and crack. */
	Shake: number;
	/** Pets pop out of the burst. */
	Pop: number;
	/** Pets stay on screen (rare pets add HoldBonus). */
	Hold: number;
	/** Pets fly down to the inventory. */
	Exit: number;
	/** Delay between neighbouring eggs/pets (capped by HATCH_LAYOUT.MaxStaggerSeconds in total). */
	Stagger: number;
}
export const HATCH_TIMING: { readonly Normal: HatchTiming; readonly Fast: HatchTiming } = {
	Normal: { Entrance: 0.4, Shake: 1.6, Pop: 0.5, Hold: 1.8, Exit: 0.45, Stagger: 0.05 },
	/** Used while auto-hatching. */
	Fast: { Entrance: 0.22, Shake: 0.7, Pop: 0.32, Hold: 0.7, Exit: 0.28, Stagger: 0.03 },
};

// ---------------------------------------------------------------------------
// Layout in front of the camera (studs)
// ---------------------------------------------------------------------------
export const HATCH_LAYOUT = {
	/** Columns used for 1-8 eggs; bigger batches pick columns from the screen aspect ratio. */
	MaxColumns: 4,
	/** Minimum distance of the grid from the camera. */
	Depth: 12,
	/** Cell size relative to the egg size. */
	SpacingFactor: 1.35,
	/** Extra room kept around the whole grid so it never touches the screen edge. */
	EdgePadding: 1.2,
	PetToEggRatio: 0.85,
	/** Eggs drop in from this many studs above their cell. */
	EggRise: 5,
	MaxStaggerSeconds: 0.3,
	/** Name labels are hidden for bigger batches to keep the screen readable. */
	MaxLabeledPets: 12,
} as const;

/** Longest side of one egg for a batch of `total` eggs. */
export function hatchEggStuds(total: number): number {
	return math.clamp(4.6 - total * 0.22, 2.6, 4.2);
}

export function hatchColumns(total: number, aspect: number): number {
	if (total <= HATCH_LAYOUT.MaxColumns) return total;
	if (total <= 8) return HATCH_LAYOUT.MaxColumns;
	return math.min(total, math.ceil(math.sqrt(total * aspect)));
}

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------
export const HATCH_VFX = {
	ShakeMinAngle: 0.05,
	ShakeMaxAngle: 0.42,
	ShakeMinFrequency: 9,
	ShakeMaxFrequency: 34,
	/** Camera field of view pulled in while the eggs shake (degrees). */
	ShakePull: 3,
	CrackStages: 3,
	SquashPulse: 0.12,
	SquashWindow: 0.04,
	FlashSeconds: 0.4,
	FlashOpacity: 0.9,
	FovRecoverSeconds: 0.55,
	DimOpacity: 0.5,
	BurstParticleBudget: 220,
	BurstParticlesPerEgg: 26,
	HoverAmplitude: 0.12,
	SwayAmplitude: 0.25,
	ExitDrop: 4,
	/** Share of the pop animation that passes before the name label appears. */
	LabelDelay: 0.35,
} as const;

export interface HatchEmphasis {
	/** Extra seconds the pets stay on screen. */
	HoldBonus: number;
	/** Sparkles per second around the pet while it is shown. */
	Sparkles: number;
	/** Back-ease overshoot of the pop (0.12 = grows 12% past its size). */
	PopOvershoot: number;
	/** Camera field of view punch at the burst (degrees). */
	FovPunch: number;
	/** Strength of the white flash at the burst (0-1). */
	Flash: number;
}
/** Rarer results get a bigger show. */
export const HATCH_EMPHASIS: Record<PetRarity, HatchEmphasis> = {
	Common: { HoldBonus: 0, Sparkles: 0, PopOvershoot: 0.12, FovPunch: 4, Flash: 0.25 },
	Uncommon: { HoldBonus: 0.1, Sparkles: 6, PopOvershoot: 0.15, FovPunch: 5, Flash: 0.35 },
	Rare: { HoldBonus: 0.3, Sparkles: 12, PopOvershoot: 0.2, FovPunch: 7, Flash: 0.5 },
	Epic: { HoldBonus: 0.7, Sparkles: 20, PopOvershoot: 0.28, FovPunch: 10, Flash: 0.75 },
	Legendary: { HoldBonus: 1.2, Sparkles: 32, PopOvershoot: 0.38, FovPunch: 14, Flash: 1 },
};

/** Variants and shiny pets are shown at least as dramatically as these rarities. */
export const HATCH_VARIANT_MIN_RARITY: Record<PetVariant, PetRarity> = {
	Normal: "Common",
	Gold: "Rare",
	Rainbow: "Epic",
};
export const HATCH_SHINY_MIN_RARITY: PetRarity = "Epic";

export function hatchEffectRarity(rarity: PetRarity, variant: PetVariant | undefined, shiny: boolean | undefined): PetRarity {
	let result = rarity;
	const variantMinimum = HATCH_VARIANT_MIN_RARITY[variant ?? "Normal"];
	if (rarityRank(variantMinimum) > rarityRank(result)) result = variantMinimum;
	if (shiny === true && rarityRank(HATCH_SHINY_MIN_RARITY) > rarityRank(result)) result = HATCH_SHINY_MIN_RARITY;
	return result;
}

// ---------------------------------------------------------------------------
// Sounds
// ---------------------------------------------------------------------------
export type HatchSoundName = "Shake" | "Crack" | "Burst" | "Reveal" | "Rare";
/** Fill in rbxassetid:// ids to enable a sound. Empty entries stay silent. */
export const HATCH_SOUNDS: Record<HatchSoundName, string> = {
	Shake: "",
	Crack: "",
	Burst: "",
	Reveal: "",
	Rare: "",
};
export const HATCH_SOUND_VOLUME = 0.7;
