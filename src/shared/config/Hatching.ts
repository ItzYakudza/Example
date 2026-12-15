import { PetRarity, PetVariant, rarityRank } from "shared/config/Pets";

/**
 * Tuning for the egg hatching animation.
 * Everything the animation reads lives here so it can be adjusted without touching code.
 */

/** Opens and closes the hatch panel while standing next to an egg. */
export const HATCH_PANEL_KEY = Enum.KeyCode.E;

export const HATCH_TEXT = {
	New: "NEW!",
	StopAuto: "STOP AUTO",
} as const;

// ---------------------------------------------------------------------------
// Timing (seconds)
// ---------------------------------------------------------------------------
export interface HatchTiming {
	/** Eggs fly in and scale up. */
	Entrance: number;
	/** Pets pop out of the burst. */
	Pop: number;
	/** Individual pets remain visible before identical results merge. */
	IndividualHold: number;
	/** Duration of the merge into grouped results. */
	Combine: number;
	/** Grouped pets stay on screen (rare pets add HoldBonus). */
	Hold: number;
	/** Pets fly down to the inventory. */
	Exit: number;
	/** Delay between neighbouring eggs/pets (capped by HATCH_LAYOUT.MaxStaggerSeconds in total). */
	Stagger: number;
}
export const HATCH_TIMING: { readonly Normal: HatchTiming; readonly Fast: HatchTiming } = {
	Normal: { Entrance: 0.4, Pop: 0.5, IndividualHold: 0.8, Combine: 0.75, Hold: 1.8, Exit: 0.45, Stagger: 0.05 },
	/** Used while auto-hatching. */
	Fast: { Entrance: 0.22, Pop: 0.32, IndividualHold: 0.35, Combine: 0.38, Hold: 0.7, Exit: 0.28, Stagger: 0.03 },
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
	/** Batches up to this size get fully decorated eggs; bigger ones get a simple shell. */
	MaxDetailedEggs: 8,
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
// Lighting rig (positions are relative to the camera, studs)
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------
export const HATCH_VFX = {
	FlashSeconds: 0.4,
	FlashOpacity: 0.18,
	FovRecoverSeconds: 0.55,
	BurstParticleBudget: 220,
	BurstParticlesPerEgg: 26,
	HoverAmplitude: 0.12,
	SwayAmplitude: 0.25,
	ExitDrop: 4,
	/** Group labels remain visible through most of the exit animation. */
	LabelDelay: 0.65,
} as const;

export interface HatchEmphasis {
	/** Extra seconds the pets stay on screen. */
	HoldBonus: number;
	/** Back-ease overshoot of the pop (0.12 = grows 12% past its size). */
	PopOvershoot: number;
	/** Camera field of view punch at the burst (degrees). */
	FovPunch: number;
	/** Strength of the white flash at the burst (0-1). */
	Flash: number;
}
/** Rarer results get a bigger show. */
export const HATCH_EMPHASIS: Record<PetRarity, HatchEmphasis> = {
	Common: { HoldBonus: 0, PopOvershoot: 0.12, FovPunch: 4, Flash: 0.2 },
	Uncommon: { HoldBonus: 0.1, PopOvershoot: 0.15, FovPunch: 5, Flash: 0.3 },
	Rare: { HoldBonus: 0.3, PopOvershoot: 0.2, FovPunch: 7, Flash: 0.4 },
	Epic: { HoldBonus: 0.7, PopOvershoot: 0.28, FovPunch: 10, Flash: 0.6 },
	Legendary: { HoldBonus: 1.2, PopOvershoot: 0.38, FovPunch: 14, Flash: 0.8 },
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
export type HatchSoundName = "Burst" | "Reveal" | "Rare";
/** Fill in rbxassetid:// ids to enable a sound. Empty entries stay silent. */
export const HATCH_SOUNDS: Record<HatchSoundName, string> = {
	Burst: "",
	Reveal: "",
	Rare: "",
};
export const HATCH_SOUND_VOLUME = 0.7;
