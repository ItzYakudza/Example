import { gemMultiplier, upgradeFactor } from "./CombatBonuses";
import type { PlayerData } from "shared/data/PlayerData";
import { VIP_GEM_MULTIPLIER } from "./Monetization";

export function levelPrice(level: number, count: number): number {
	let total = 0;
	for (let i = 0; i < count; i++) total += math.floor(38 * 1.15 ** (level + i));
	return total;
}

export function targetWave(rank: number): number {
	return 15 + rank * 10;
}

export function arenaGems(rank: number, boost: number, vip: boolean): number {
	const base = rank === 0 ? 100 : rank === 1 ? 250 : 500 + 200 * (rank - 2);
	return math.floor(base * gemMultiplier(boost) * (vip ? VIP_GEM_MULTIPLIER : 1));
}

/** Administrative rank grants only. Gameplay always grants a single rebirth. */
export function rebirthBatchGems(rank: number, count: number, boost: number, vip: boolean): number {
	if (count <= 0) return 0;
	const endRank = rank + count;
	const first = math.max(rank, 2);
	const n = math.max(0, endRank - first);
	const base = (rank === 0 ? 100 : 0) + (rank <= 1 && endRank > 1 ? 250 : 0)
		+ n * (500 + 100 * (first + endRank - 5));
	return math.floor(base * gemMultiplier(boost) * (vip ? VIP_GEM_MULTIPLIER : 1));
}

export function shardDrop(wave: number, data: PlayerData): number {
	const boost = data.BoostUntil.Shards > os.time() ? 2 : 1;
	const vip = data.GamePasses.VIP?.Owned ? 1.1 : 1;
	return math.floor(5 * 1.12 ** math.min(wave, 180) * boost * vip * upgradeFactor("ShardBonus", data.Upgrades.ShardBonus ?? 0));
}

export function startingShards(level: number): number {
	return math.floor(60 * level ** 1.6);
}
