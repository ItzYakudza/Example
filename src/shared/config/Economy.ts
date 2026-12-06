// shared/config/Economy.ts
// Shared economy formulas used by both server validation and client previews.

import { clickPowerMultiplier, gemMultiplier } from "shared/config/Upgrades";
import { equippedPetMultiplier, PetLike } from "shared/config/Pets";

const REBIRTH_BASE_CLICKS = 400;
const REBIRTH_LINEAR_COST = 150;
/** A gentle quadratic term makes late rebirths progressively slower without a hard cap. */
const REBIRTH_QUADRATIC_COST = 0.025;

export const MILESTONE_EVERY = 25;

export function rebirthCost(rebirths: number): number {
 return math.floor(
  REBIRTH_BASE_CLICKS + REBIRTH_LINEAR_COST * rebirths + REBIRTH_QUADRATIC_COST * rebirths * rebirths,
 );
}

export function rebirthGems(rebirths: number): number {
 return 5 + rebirths * 2;
}

export { REBIRTH_OPTIONS, isRebirthOption } from "shared/config/RebirthOptions";

export function rebirthBatchCost(rebirths: number, count: number): number {
 if (count <= 0) return 0;

 const n = count;
 const sumRebirths = (n * (2 * rebirths + n - 1)) / 2;
 const sumSquaredRebirths =
  n * rebirths * rebirths +
  rebirths * n * (n - 1) +
  (n * (n - 1) * (2 * n - 1)) / 6;

 return math.floor(
  REBIRTH_BASE_CLICKS * n +
   REBIRTH_LINEAR_COST * sumRebirths +
   REBIRTH_QUADRATIC_COST * sumSquaredRebirths,
 );
}

export function rebirthBatchGems(rebirths: number, count: number, gemBoostLevel = 0): number {
 if (count <= 0) return 0;
 const n = count;
 const r = rebirths;
 const total = 5 * n + 2 * n * r + n * (n - 1);
 return math.floor(total * gemMultiplier(gemBoostLevel));
}

export function clickMultiplier(rebirths: number): number {
 return 1 + rebirths * 0.5;
}

export function clickAmount(rebirths: number, clickPowerLevel = 0): number {
 return clickMultiplier(rebirths) * clickPowerMultiplier(clickPowerLevel);
}

/** Daily and Spin click bursts use the same base click value as gameplay, including equipped pets. */
export function rewardClickAmount(rebirths: number, clickPowerLevel: number, pets: PetLike[]): number {
 return clickAmount(rebirths, clickPowerLevel) * equippedPetMultiplier(pets);
}

export const GOLDEN_HOUR = {
 Name: "GOLDEN HOUR",
 Multiplier: 2,
 Duration: 90,
} as const;
