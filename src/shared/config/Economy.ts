// shared/config/Economy.ts
// Shared economy formulas used by both server validation and client previews.

import { clickPowerMultiplier, gemMultiplier } from "shared/config/Upgrades";
import { equippedPetMultiplier } from "shared/config/Pets";
import type { PetLike } from "shared/config/Pets";
import { VIP_CLICK_MULTIPLIER, VIP_GEM_MULTIPLIER } from "shared/config/Monetization";

/** A new player earns 100 Clicks from the very first click. All Click prices scale with this baseline. */
export const BASE_CLICK_REWARD = 100;

export const REBIRTH_BASE_CLICKS = 25_000;
export const REBIRTH_LINEAR_COST = 10_000;
export const REBIRTH_QUADRATIC_COST = 2.5;

/** Rebirth click scaling is front-loaded, then slows sharply after the first 100 rebirths. */
export const REBIRTH_FAST_GROWTH = 0.045;
export const REBIRTH_SLOW_GROWTH = 0.0015;
export const REBIRTH_FAST_GROWTH_LIMIT = 100;

export const MILESTONE_EVERY = 25;

export function rebirthCost(rebirths: number): number {
 return math.floor(REBIRTH_BASE_CLICKS + REBIRTH_LINEAR_COST * rebirths + REBIRTH_QUADRATIC_COST * rebirths * rebirths);
}

/** Gem reward for the next single rebirth. Rewards grow logarithmically instead of linearly. */
export function rebirthGems(rebirths: number): number {
 return 7 + math.floor(1.5 * math.log10(rebirths + 1));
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
export function rebirthBatchGems(rebirths: number, count: number, gemBoostLevel = 0, vip = false): number {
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
  if (overlapEnd >= overlapStart) baseGems += (7 + tier) * (overlapEnd - overlapStart + 1);
  tier++;
 }
 return math.floor(baseGems * gemMultiplier(gemBoostLevel) * (vip ? VIP_GEM_MULTIPLIER : 1));
}

/** Rebirth-only scaling grows quickly for the first 100 rebirths, then at a gentler rate. */
export function rebirthClickMultiplier(rebirths: number): number {
 const fastRebirths = math.min(math.max(rebirths, 0), REBIRTH_FAST_GROWTH_LIMIT);
 const slowRebirths = math.max(rebirths - REBIRTH_FAST_GROWTH_LIMIT, 0);
 return 1 + fastRebirths * REBIRTH_FAST_GROWTH + slowRebirths * REBIRTH_SLOW_GROWTH;
}

/** Complete click multiplier shared by the server and client. */
export function clickMultiplier(
 rebirths: number,
 clickPowerLevel = 0,
 pets: PetLike[] = [],
 vip = false,
): number {
 return BASE_CLICK_REWARD * rebirthClickMultiplier(rebirths) * clickPowerMultiplier(clickPowerLevel) * equippedPetMultiplier(pets) * (vip ? VIP_CLICK_MULTIPLIER : 1);
}

/** Base click value without pets, retained for systems that need the base amount. */
export function clickAmount(rebirths: number, clickPowerLevel = 0, vip = false): number {
 return BASE_CLICK_REWARD * rebirthClickMultiplier(rebirths) * clickPowerMultiplier(clickPowerLevel) * (vip ? VIP_CLICK_MULTIPLIER : 1);
}

/** Daily and Spin click bursts use the same shared click formula, including equipped pets. */
export function rewardClickAmount(rebirths: number, clickPowerLevel: number, pets: PetLike[], vip = false): number {
 return clickMultiplier(rebirths, clickPowerLevel, pets, vip);
}

