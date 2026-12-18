/**
 * Pet inventory capacities and their upgrade progression.
 *
 * Keep the base capacity, per-level increase and maximum upgrade level together.
 * Upgrades.ts reads MaxLevel from this config, while all pet systems use the
 * limit helpers below. This prevents upgrade levels and capacity caps drifting
 * apart when the balance changes.
 */
export const PET_CAPACITY = {
	EquipPets: {
		Base: 3,
		PerLevel: 1,
		MaxLevel: 3,
	},
	PetStorage: {
		Base: 100,
		PerLevel: 50,
		MaxLevel: 2,
	},
} as const;

function getCapacity(base: number, perLevel: number, maxLevel: number, level: number): number {
	const safeLevel = typeIs(level, "number") && level === level && math.abs(level) < math.huge
		? math.clamp(math.floor(level), 0, maxLevel)
		: 0;
	return base + safeLevel * perLevel;
}

export const BASE_EQUIPPED_PETS = PET_CAPACITY.EquipPets.Base;
export const EQUIPPED_PETS_PER_UPGRADE = PET_CAPACITY.EquipPets.PerLevel;
export const BONUS_EQUIP_SLOTS = 2;
export const MAX_EQUIPPED_PETS = BONUS_EQUIP_SLOTS + getCapacity(
	PET_CAPACITY.EquipPets.Base,
	PET_CAPACITY.EquipPets.PerLevel,
	PET_CAPACITY.EquipPets.MaxLevel,
	PET_CAPACITY.EquipPets.MaxLevel,
);

export const BASE_PET_INVENTORY = PET_CAPACITY.PetStorage.Base;
export const PET_STORAGE_PER_UPGRADE = PET_CAPACITY.PetStorage.PerLevel;
export const MAX_PET_INVENTORY = getCapacity(
	PET_CAPACITY.PetStorage.Base,
	PET_CAPACITY.PetStorage.PerLevel,
	PET_CAPACITY.PetStorage.MaxLevel,
	PET_CAPACITY.PetStorage.MaxLevel,
);

export function equippedPetLimit(level: number, passes?: Record<string, { Owned: boolean }>): number {
	const bonus = passes?.ExtraTeam?.Owned ? BONUS_EQUIP_SLOTS : 0;
	return bonus + getCapacity(
		PET_CAPACITY.EquipPets.Base,
		PET_CAPACITY.EquipPets.PerLevel,
		PET_CAPACITY.EquipPets.MaxLevel,
		level,
	);
}

export function petInventoryLimit(level: number, extraSlots = 0): number {
	const bonus = typeIs(extraSlots, "number") && extraSlots === extraSlots && extraSlots > 0
		? math.floor(extraSlots)
		: 0;
	return getCapacity(
		PET_CAPACITY.PetStorage.Base,
		PET_CAPACITY.PetStorage.PerLevel,
		PET_CAPACITY.PetStorage.MaxLevel,
		level,
	) + bonus;
}
