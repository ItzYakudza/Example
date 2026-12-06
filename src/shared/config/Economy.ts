// shared/config/Economy.ts
// Shared economy formulas used by both server validation and client previews.

import { clickPowerMultiplier, gemMultiplier } from "shared/config/Upgrades";
import { equippedPetMultiplier, PetLike } from "shared/config/Pets";

export const REBIRTH_BASE_CLICKS = 250;
export const REBIRTH_LINEAR_COST = 100;
export const REBIRTH_QUADRATIC_COST = 0.025;

/** Rebirth click scaling is intentionally front-loaded, then slows after the first 100 rebirths. */
export const REBIRTH_FAST_GROWTH = 0.1;
export const REBIRTH_SLOW_GROWTH = 0.01;
export const REBIRTH_FAST_GROWTH_LIMIT = 100;

export const MILESTONE_EVERY = 25;

export function rebirthCost(rebirths: number): number {
 return math.floor(REBIRTH_BASE_CLICKS + REBIRTH_LINEAR_COST * rebirths + REBIRTH_QUADRATIC_COST * rebirths * rebirths);
}

/** Gem reward for the next single rebirth. Rewards grow logarithmically instead of linearly. */
export function rebirthGems(rebirths: number): number {
 return 5 + math.floor(1.5 * math.log10(rebirths + 1));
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

/** Sum logarithmic rebirth rewards in O(log(rebirths + count)) by reward tier. */
export function rebirthBatchGems(rebirths: number, count: number, gemBoostLevel = 0): number {
 if (count <= 0) return 0;
 const first = rebirths;
 const last = rebirths + count - 1;
 let baseGems = 0;
 let tier = 0;
 while (true) {
  const tierStart = math.ceil(10 ** (tier / 1.5)) - 1;
  if (tierStart > last) break;
  const tierEnd = math.ceil(10 ** ((tier + 1) / 1.5)) - 2;
  const overlapStart = math.max(first, tierStart);
  const overlapEnd = math.min(last, tierEnd);
  if (overlapEnd >= overlapStart) baseGems += (5 + tier) * (overlapEnd - overlapStart + 1);
  tier++;
 }
 return math.floor(baseGems * gemMultiplier(gemBoostLevel));
}

/** Rebirth click value grows quickly for the first 100 rebirths, then at a gentler rate. */
export function clickMultiplier(rebirths: number): number {
 const fastRebirths = math.min(math.max(rebirths, 0), REBIRTH_FAST_GROWTH_LIMIT);
 const slowRebirths = math.max(rebirths - REBIRTH_FAST_GROWTH_LIMIT, 0);
 return 1 + fastRebirths * REBIRTH_FAST_GROWTH + slowRebirths * REBIRTH_SLOW_GROWTH;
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
