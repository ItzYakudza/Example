import { upgradeFactor } from "./CombatBonuses";
import type { PetRecord } from "shared/data/PetStacks";
import type { Potion } from "shared/data/PlayerData";
import { getPetMultiplier, PETS, PET_RARITY_ORDER, type PetLike, type PetDefinition, type PetVariant } from "./Pets";

export const ARENA = {
	Tick: 0.25,
	Slots: 6,
	SpawnZ: 17,
	EnemyZ: -10,
	EnemySpacing: 8,
	TeamColumns: 4,
	TeamSpacing: 6,
	BossTime: 30,
	BossEvery: 10,
	MiniBossEvery: 5,
	MagePower: 2.6,
	ArcherPower: 5,
	ReplayPower: 2,
	ServerLuckFactor: 1.1,
	ServerLuckEvery: 10,
	ChargeTime: 12,
	StrikeCooldown: 3,
	StrikePower: 0.75,
	PotionTime: 900,
	GoldenEvery: 10,
	RainbowEvery: 50,
	FuseCount: 5,
	MaxLevel: 180,
	RollCooldown: 1.5,
	MinCooldown: 0.3,
	OrbLifetime: 12,
	OrbRange: 5,
	IndexBonus: 0.005,
	EnemyCount: 3,
	Heal: 0.3,
	ShieldSeconds: 4,
	HasteSeconds: 5,
	Haste: 1.2,
	OrbChance: 0.09,
	DamageSeconds: 10,
	LuckSeconds: 600,
	MilestoneGems: 5,
	Checkpoint: 5,
} as const;

export const PLAYTIME_DROPS: readonly { Minutes: number; Kind: Potion }[] = [
	{ Minutes: 5, Kind: "Luck" }, { Minutes: 15, Kind: "Shards" },
	{ Minutes: 30, Kind: "Damage" }, { Minutes: 60, Kind: "Damage" },
];
export const POTIONS: readonly Potion[] = ["Luck", "Shards", "Damage"];
export const ROLES = ["Warrior", "Mage", "Archer", "Support"] as const;
export type Role = typeof ROLES[number];
const roles: Record<string, Role> = {
	Bunny: "Warrior", Fox: "Archer", Deer: "Mage", Owl: "Support", Treant: "Warrior",
	Crab: "Warrior", Seal: "Support", Shark: "Archer", Dolphin: "Support", Kraken: "Mage",
	Alien: "Archer", MoonCat: "Support", Comet: "Mage", UFO: "Archer", GalaxyDragon: "Warrior",
	MysticLuckyDragon: "Mage", MultidimensionalDragon: "Archer",
};

export function petRole(id: string): Role {
	return roles[id] ?? "Archer";
}

/** Only spare copies can be consumed. A pet's trained levels must never disappear in fusion. */
export function canFuse(pet: PetRecord): boolean {
	return !pet.Equipped && !pet.Locked && !pet.Shiny && pet.Variant === "Normal" && (pet.Level ?? 1) === 1;
}

export function rollDelay(speed: number, fast: boolean): number {
	return math.max(ARENA.MinCooldown, ARENA.RollCooldown / upgradeFactor("RollSpeed", speed) / (fast ? 2 : 1));
}

export function guaranteedVariant(roll: number): PetVariant {
	if (roll % ARENA.RainbowEvery === 0) return "Rainbow";
	if (roll % ARENA.GoldenEvery === 0) return "Gold";
	return "Normal";
}

const pools = PET_RARITY_ORDER.map(rarity => PETS.filter(pet => pet.Rarity === rarity));
export function rollSpecies(roll: number, luck: number): PetDefinition {
	if (roll === 1) return pools[1][0];
	const draw = math.random() * 100 / luck;
	const pool = pools[draw < 0.4 ? 4 : draw < 3 ? 3 : draw < 12 ? 2 : draw < 36 ? 1 : 0];
	return pool[math.random(0, pool.size() - 1)];
}

export function petDps(pet: PetLike): number {
	return 10 * getPetMultiplier(pet);
}

export function petHealth(pet: PetLike): number {
	return math.floor((petRole(pet.PetId) === "Warrior" ? 144 : 100) * math.sqrt(getPetMultiplier(pet)));
}

export function waveKind(wave: number): "Boss" | "Mini-boss" | "Wave" {
	return wave % ARENA.BossEvery === 0 ? "Boss" : wave % ARENA.MiniBossEvery === 0 ? "Mini-boss" : "Wave";
}

// Growth softens beyond the introductory waves. Keep combat in safe integer range on long saves.
export function waveHealth(wave: number): number {
	const early = math.min(wave, 10);
	const middle = math.clamp(wave - 10, 0, 15);
	const late = math.clamp(wave - 25, 0, 10);
	const scale = (100 + 116 * (early - 1)) * 1.115 ** (early - 1) * 1.118 ** middle * 1.075 ** late;
	const tail = 1 + math.max(0, math.min(wave, 240) - 35) * 0.045;
	return math.floor(1.08 * scale * tail ** 2 * (wave % ARENA.MiniBossEvery === 0 ? 1.18 : 1));
}

export function waveAttack(wave: number): number {
	return (0.55 + 0.32 * math.min(wave, 15)) * (1 + math.max(0, math.min(200, wave) - 15) * 0.022);
}

export function enemyPosition(center: CFrame, count: number, index: number, height: number): Vector3 {
	return center.PointToWorldSpace(new Vector3((index - (count - 1) / 2) * ARENA.EnemySpacing, height, ARENA.EnemyZ));
}

export function teamPosition(center: CFrame, count: number, index: number): Vector3 {
	const row = math.floor(index / ARENA.TeamColumns);
	const width = math.min(count - row * ARENA.TeamColumns, ARENA.TeamColumns);
	const x = (index % ARENA.TeamColumns - (width - 1) / 2) * ARENA.TeamSpacing;
	return center.PointToWorldSpace(new Vector3(x, 0, 2 + row * 5));
}

export function rankPower(rank: number): number {
	return 1.15 ** math.min(2, rank) * (1 + math.min(18, math.max(0, rank - 2)) * 0.45);
}

export function retryWave(best: number): number {
	return math.max(1, best - ARENA.Checkpoint + 1);
}

export function retryPower(attempts: number): number {
	return 1 + math.min(12, attempts) * 0.85;
}

export function enemySpecies(wave: number, index: number): string {
	if (wave % ARENA.BossEvery === 0) return "GalaxyDragon";
	if (wave % ARENA.MiniBossEvery === 0) return "Kraken";
	const rivals = ["Crab", "Fox", "Alien", "Shark", "Comet", "Treant"];
	return rivals[(wave + index - 1) % rivals.size()];
}
