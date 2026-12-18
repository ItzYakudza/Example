import type { PetInstance, PetStack } from "./PlayerData";
import type { PetVariant } from "shared/config/Pets";

/** Flattened client/visual representation; never persisted in PlayerData.Pets. */
export interface PetRecord {
	Id: string;
	PetId: string;
	AcquiredAt: number;
	Equipped: boolean;
	EquippedAt?: number;
	Level?: number;
	Variant: PetVariant;
	Shiny: boolean;
	Locked: boolean;
}

/** Stable identity shared by every copy of the same pet type and variant. */
export function petStackId(pet: Pick<PetRecord, "PetId" | "Variant" | "Shiny">): string {
	return pet.PetId + ":" + (pet.Variant ?? "Normal") + ":" + (pet.Shiny ? "S" : "N");
}

export function flattenPetStacks(stacks: PetStack[] | undefined): PetRecord[] {
	const records: PetRecord[] = [];
	for (const stack of stacks ?? []) {
		for (const instance of stack.Instances ?? []) {
			records.push({
				Id: instance.Id, PetId: stack.PetId, AcquiredAt: instance.AcquiredAt,
				Equipped: instance.Equipped, EquippedAt: instance.EquippedAt, Level: instance.Level ?? 1,
				Variant: stack.Variant, Shiny: stack.Shiny, Locked: stack.Locked,
			});
		}
	}
	return records;
}

/** Rebuild canonical stacks from individual instances while preserving instance IDs and equip order. */
export function groupPetRecords(records: PetRecord[]): PetStack[] {
	const byKey = new Map<string, PetStack>();
	const ordered: PetStack[] = [];
	for (const record of records) {
		const key = petStackId(record);
		let stack = byKey.get(key);
		if (!stack) {
			stack = {
				Id: key, PetId: record.PetId,
				Variant: record.Variant === "Gold" || record.Variant === "Rainbow" ? record.Variant : "Normal",
				Shiny: record.Shiny === true, Locked: record.Locked === true, Instances: [],
			};
			byKey.set(key, stack);
			ordered.push(stack);
		}
		// Locking is stack-wide. Any protected legacy copy protects the resulting stack.
		stack.Locked = stack.Locked || record.Locked === true;
		const instance: PetInstance = {
			Id: record.Id, AcquiredAt: record.AcquiredAt, Equipped: record.Equipped === true,
			EquippedAt: record.EquippedAt, Level: record.Level ?? 1,
		};
		stack.Instances.push(instance);
	}
	return ordered;
}

export function petStackCount(stacks: PetStack[] | undefined): number {
	let count = 0;
	for (const stack of stacks ?? []) count += stack.Instances?.size() ?? 0;
	return count;
}

export function normalizePetVariant(value: string): PetVariant {
	return value === "Gold" || value === "Rainbow" ? value : "Normal";
}
