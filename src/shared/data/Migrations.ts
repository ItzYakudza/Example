import { RunService } from "@rbxts/services";
import { DATA_VERSION } from "./PlayerData";
import type { PetStack, PlayerData } from "./PlayerData";
import type { PetRecord } from "./PetStacks";
import { bestPetIds, PET_RARITY_ORDER } from "shared/config/Pets";
import type { PetRarity } from "shared/config/Pets";
import { DEFAULT_PLAYER_SETTINGS, isGraphicsMode } from "shared/config/Settings";

function stackKey(pet: Pick<PetRecord, "PetId" | "Variant" | "Shiny">): string {
	return pet.PetId + ":" + (pet.Variant ?? "Normal") + ":" + (pet.Shiny === true ? "S" : "N");
}

/** migrations[n] converts schema n to n + 1. */
const migrations: Record<number, (data: PlayerData) => void> = {
	[23]: (data) => {
		const settings = data.Settings as PlayerData["Settings"] & { HidePets?: string };
		settings.HidePets = settings.HidePets === "Others" || settings.HidePets === "All" ? settings.HidePets : DEFAULT_PLAYER_SETTINGS.HidePets;
	},
	[22]: (data) => {
		const quests = data.Quests as PlayerData["Quests"] & { Tiers?: Partial<PlayerData["Quests"]["Tiers"]> };
		const tiers: Partial<PlayerData["Quests"]["Tiers"]> = typeIs(quests.Tiers, "table") ? quests.Tiers : {};
		for (const id of ["Clicks", "Eggs", "Rebirths", "Spins", "Crits", "Gems", "Upgrades", "SpendGems"] as const) {
			tiers[id] = typeIs(tiers[id], "number") ? math.max(0, math.floor(tiers[id]!)) : 0;
		}
		quests.Tiers = tiers as PlayerData["Quests"]["Tiers"];
	},
	[21]: (data) => {
		const record = data as unknown as { Quests?: Partial<PlayerData["Quests"]> };
		const quests = record.Quests;
		if (!typeIs(quests, "table")) return;
		quests.Upgrades = typeIs(quests.Upgrades, "number") ? quests.Upgrades : 0;
		quests.SpendGems = typeIs(quests.SpendGems, "number") ? quests.SpendGems : 0;
		const claimed: Partial<PlayerData["Quests"]["Claimed"]> = typeIs(quests.Claimed, "table") ? quests.Claimed : {};
		claimed.Upgrades = claimed.Upgrades === true;
		claimed.SpendGems = claimed.SpendGems === true;
		quests.Claimed = claimed as PlayerData["Quests"]["Claimed"];
	},
	[20]: (data) => {
		const record = data as unknown as { Quests?: Partial<PlayerData["Quests"]> };
		const quests = record.Quests;
		if (!typeIs(quests, "table")) return;
		quests.Spins = typeIs(quests.Spins, "number") ? quests.Spins : 0;
		quests.Crits = typeIs(quests.Crits, "number") ? quests.Crits : 0;
		quests.Gems = typeIs(quests.Gems, "number") ? quests.Gems : 0;
		const claimed: Partial<PlayerData["Quests"]["Claimed"]> = typeIs(quests.Claimed, "table") ? quests.Claimed : {};
		claimed.Spins = claimed.Spins === true;
		claimed.Crits = claimed.Crits === true;
		claimed.Gems = claimed.Gems === true;
		quests.Claimed = claimed as PlayerData["Quests"]["Claimed"];
	},
	[19]: (data) => {
		const record = data as unknown as { Quests?: PlayerData["Quests"] };
		if (!typeIs(record.Quests, "table")) record.Quests = { Day: 0, Clicks: 0, Eggs: 0, Rebirths: 0, Spins: 0, Crits: 0, Gems: 0, Upgrades: 0, SpendGems: 0, Claimed: { Clicks: false, Eggs: false, Rebirths: false, Spins: false, Crits: false, Gems: false, Upgrades: false, SpendGems: false }, Tiers: { Clicks: 0, Eggs: 0, Rebirths: 0, Spins: 0, Crits: 0, Gems: 0, Upgrades: 0, SpendGems: 0 } };
	},
	[18]: (data) => {
		data.Totals = { Clicks: 0, Gems: 0 };
	},
	[17]: (data) => {
		const record = data as unknown as { Totals?: Record<string, number>; OpenedEggs?: number };
		const totals = typeIs(record.Totals, "table") ? record.Totals : {};
		if (!typeIs(totals.Clicks, "number")) totals.Clicks = math.max(0, data.Clicks);
		if (!typeIs(totals.Gems, "number")) totals.Gems = math.max(0, data.Gems);
		record.Totals = totals;
		if (!typeIs(record.OpenedEggs, "number")) record.OpenedEggs = 0;
	},
	[16]: (data) => {
		const settings = data.Settings as PlayerData["Settings"] & { GraphicsMode?: string };
		settings.SfxVolume = typeIs(settings.SfxVolume, "number") ? math.clamp(settings.SfxVolume, 0, 1) : DEFAULT_PLAYER_SETTINGS.SfxVolume;
		settings.GraphicsMode = isGraphicsMode(settings.GraphicsMode) ? settings.GraphicsMode : DEFAULT_PLAYER_SETTINGS.GraphicsMode;
	},
	[15]: (data) => {
		const raw = (data as unknown as { Settings?: Partial<PlayerData["Settings"]> }).Settings;
		const validVolume = (value: unknown, fallback: number) =>
			typeIs(value, "number") && value >= 0 && value <= 1 ? value : fallback;
		const keepRarity = raw?.KeepRarity;
		data.Settings = {
			SoundsEnabled: raw?.SoundsEnabled !== false,
			SfxVolume: validVolume(raw?.SfxVolume, DEFAULT_PLAYER_SETTINGS.SfxVolume),
			MusicVolume: validVolume(raw?.MusicVolume, DEFAULT_PLAYER_SETTINGS.MusicVolume),
			KeepRarity: keepRarity === "All" || (keepRarity !== undefined && PET_RARITY_ORDER.includes(keepRarity as PetRarity))
				? keepRarity as PlayerData["Settings"]["KeepRarity"]
				: DEFAULT_PLAYER_SETTINGS.KeepRarity,
			HidePets: DEFAULT_PLAYER_SETTINGS.HidePets,
			GraphicsMode: DEFAULT_PLAYER_SETTINGS.GraphicsMode,
		};
	},
	[14]: (data) => {
		const legacy = (data as unknown as { Pets?: PetRecord[] }).Pets ?? [];
		const stacks = new Map<string, PetStack>();
		for (const raw of legacy) {
			const pet = raw as PetRecord;
			const variant = pet.Variant === "Gold" || pet.Variant === "Rainbow" ? pet.Variant : "Normal";
			const shiny = pet.Shiny === true;
			const key = stackKey({ PetId: pet.PetId, Variant: variant, Shiny: shiny });
			let stack = stacks.get(key);
			if (!stack) {
				stack = { Id: key, PetId: pet.PetId, Variant: variant, Shiny: shiny, Locked: false, Instances: [] };
				stacks.set(key, stack);
			}
			// Protect the entire merged stack if any legacy copy was locked.
			stack.Locked = stack.Locked || pet.Locked === true;
			stack.Instances.push({
				Id: pet.Id,
				AcquiredAt: typeIs(pet.AcquiredAt, "number") ? pet.AcquiredAt : 0,
				Equipped: pet.Equipped === true,
				EquippedAt: pet.EquippedAt,
			});
		}
		const migrated: PetStack[] = [];
		for (const [, stack] of stacks) migrated.push(stack);
		// Map insertion order preserves the first appearance of each stack in the legacy inventory.
		data.Pets = migrated;
	},
	[13]: (data) => {
		let order = 0;
		const legacy = (data as unknown as { Pets?: PetRecord[] }).Pets ?? [];
		for (const pet of legacy) {
			if (!pet.Equipped) { pet.EquippedAt = undefined; continue; }
			pet.EquippedAt = ++order;
		}
	},
	[12]: (data) => {
		const upgrades = data.Upgrades ?? {};
		if (upgrades.PetStorage === undefined) upgrades.PetStorage = 2;
		data.Upgrades = upgrades;
		const legacy = (data as unknown as { Pets?: PetRecord[] }).Pets ?? [];
		const previouslyEquipped = legacy.filter(pet => pet.Equipped);
		const keepEquipped = new Set(bestPetIds(previouslyEquipped, 3));
		for (const pet of legacy) if (pet.Equipped && !keepEquipped.has(pet.Id)) pet.Equipped = false;
	},
	[11]: (data) => {
		const record = data as unknown as Record<string, unknown>;
		const oldAutoClick = record.AutoClick;
		if (typeIs(oldAutoClick, "table")) record.AutoClick = (oldAutoClick as Record<string, unknown>).Free === true;
		else if (!typeIs(oldAutoClick, "boolean")) record.AutoClick = false;
		const gamePasses = typeIs(record.GamePasses, "table") ? record.GamePasses as Record<string, unknown> : {};
		delete gamePasses.AutoClicker;
		const upgrades = typeIs(record.Upgrades, "table") ? record.Upgrades as Record<string, unknown> : {};
		delete upgrades.ComboPower; delete upgrades.ComboKeeper; delete upgrades.ComboSpeed; delete upgrades.Category_Combo;
		data.Upgrades = upgrades as PlayerData["Upgrades"];
	},
	[10]: (data) => { data.TutorialCompleted = true; delete (data as unknown as Record<string, unknown>).Unlocks; },
	[9]: (data) => { delete (data as unknown as Record<string, unknown>).Unlocks; },
	[8]: (data) => {
		const record = data as unknown as Record<string, unknown>;
		const upgrades = typeIs(record.Upgrades, "table") ? record.Upgrades as Record<string, unknown> : {};
		const allowed = new Set(["ClickPower","AutoClicker","GemBoost","RebirthSlots","CritChance","CritPower","ComboPower","ComboKeeper","ComboSpeed","GemFinder","Category_Precision","Category_Combo","Category_Fortune"]);
		for (const [key, value] of pairs(upgrades)) if (!allowed.has(key as string) || !typeIs(value, "number") || value < 0 || value % 1 !== 0 || value !== value) delete upgrades[key as string];
		data.Upgrades = upgrades as PlayerData["Upgrades"];
	},
	[7]: (data) => {
		const upgrades = data.Upgrades ?? {};
		if ((upgrades.CritChance ?? 0) > 0 || (upgrades.CritPower ?? 0) > 0) upgrades.Category_Precision = 1;
		if ((upgrades.GemFinder ?? 0) > 0) upgrades.Category_Fortune = 1;
		data.Upgrades = upgrades;
	},
	[6]: (data) => {
		const record = data as unknown as Record<string, unknown>;
		const oldAuto = (record.Auto ?? {}) as Record<string, unknown>;
		data.AutoClick = oldAuto.Free === true;
		data.AutoRebirth = { Enabled: oldAuto.Rebirth === true, RebirthCount: typeIs(oldAuto.RebirthCount, "number") && oldAuto.RebirthCount >= 0 ? oldAuto.RebirthCount : 0 };
		delete record.Auto;
	},
	[5]: (data) => {
		const record = data as unknown as Record<string, unknown>;
		const auto = (record.Auto ?? {}) as Record<string, unknown>;
		record.Auto = auto;
		if (!typeIs(auto.Rebirth, "boolean")) auto.Rebirth = false;
		if (!typeIs(auto.RebirthCount, "number") || auto.RebirthCount < 0) auto.RebirthCount = 0;
	},
	[4]: (data) => {
		const record = data as unknown as Record<string, unknown>;
		const auto = (record.Auto ?? {}) as Record<string, unknown>;
		record.Auto = auto;
		if (!typeIs(auto.RebirthCount, "number")) auto.RebirthCount = 1;
		delete record.Achievements;
	},
	[3]: (data) => {
		const upgrades = data.Upgrades as unknown as Record<string, number | undefined>;
		let refund = 0;
		for (let level = 0; level < (upgrades["AutoPower"] ?? 0); level++) refund += math.floor(100 * 1.5 ** level);
		data.Gems += refund; delete upgrades.AutoPower;
	},
	[2]: (data) => {
		for (const pet of ((data as unknown as { Pets?: PetRecord[] }).Pets ?? [])) {
			const record = pet as PetRecord & { Variant?: string; Shiny?: boolean; Locked?: boolean };
			record.Variant = record.Variant === "Gold" || record.Variant === "Rainbow" ? record.Variant : "Normal";
			record.Shiny = record.Shiny === true; record.Locked = record.Locked === true;
		}
	},
	[1]: (data) => { (data as unknown as Record<string, unknown>).Pets = []; },
};

const studioTestMigrations: Record<number, (data: PlayerData) => void> = { [0]: (_data) => {} };
function isEmpty(value: object): boolean { for (const _key of pairs(value)) return false; return true; }

export function migrateData(data: PlayerData): void {
	const record = data as unknown as Record<string, unknown>;
	const isNewProfile = !typeIs(record.Version, "number") && isEmpty(data);
	if (RunService.IsStudio()) studioTestMigrations[0](data);
	if (isNewProfile) return;
	if (!typeIs(record.Version, "number")) record.Version = 1;
	let version = data.Version;
	if (version > DATA_VERSION) return;
	while (version < DATA_VERSION) {
		const step = migrations[version];
		assert(step !== undefined, "[Migrations] No migration from v" + version + " to v" + (version + 1));
		step(data);
		version++;
	}
	data.Version = DATA_VERSION;
}
