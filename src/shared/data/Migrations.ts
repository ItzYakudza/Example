import { RunService } from "@rbxts/services";
import { DATA_VERSION, PetRecord, PlayerData } from "./PlayerData";
import { bestPetIds } from "shared/config/Pets";

/** migrations[n] переводит данные версии n в версию n + 1. */
const migrations: Record<number, (data: PlayerData) => void> = {
 [13]: (data) => {
  let order = 0;
  for (const pet of data.Pets ?? []) {
   if (!pet.Equipped) {
    pet.EquippedAt = undefined;
    continue;
   }
   pet.EquippedAt = ++order;
  }
 },
 [12]: (data) => {
  const upgrades = data.Upgrades ?? {};
  // Existing profiles had the full 200-slot inventory before storage upgrades existed.
  if (upgrades.PetStorage === undefined) upgrades.PetStorage = 2;
  data.Upgrades = upgrades;

  const previouslyEquipped = (data.Pets ?? []).filter(pet => pet.Equipped);
  const keepEquipped = new Set(bestPetIds(previouslyEquipped, 3));
  for (const pet of data.Pets ?? []) {
   if (pet.Equipped && !keepEquipped.has(pet.Id)) pet.Equipped = false;
  }
 },
 [11]: (data) => {
  const record = data as unknown as Record<string, unknown>;
  const oldAutoClick = record.AutoClick;
  if (typeIs(oldAutoClick, "table")) {
   const old = oldAutoClick as Record<string, unknown>;
   record.AutoClick = old.Free === true;
  } else if (!typeIs(oldAutoClick, "boolean")) {
   record.AutoClick = false;
  }
  const gamePasses = typeIs(record.GamePasses, "table") ? record.GamePasses as Record<string, unknown> : {};
  delete gamePasses.AutoClicker;
  const upgrades = typeIs(record.Upgrades, "table") ? record.Upgrades as Record<string, unknown> : {};
  delete upgrades.ComboPower;
  delete upgrades.ComboKeeper;
  delete upgrades.ComboSpeed;
  delete upgrades.Category_Combo;
  data.Upgrades = upgrades as PlayerData["Upgrades"];
 },
 [9]: (data) => {
  const record = data as unknown as Record<string, unknown>;
  delete record.Unlocks;
 },
 [10]: (data) => {
  const record = data as unknown as Record<string, unknown>;
  data.TutorialCompleted = true;
  delete record.Unlocks;
 },
 [8]: (data) => {
  const record = data as unknown as Record<string, unknown>;
  const upgrades = typeIs(record.Upgrades, "table") ? record.Upgrades as Record<string, unknown> : {};
  const allowed = new Set(["ClickPower", "AutoClicker", "GemBoost", "RebirthSlots", "CritChance", "CritPower", "ComboPower", "ComboKeeper", "ComboSpeed", "GemFinder", "Category_Precision", "Category_Combo", "Category_Fortune"]);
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
  data.AutoRebirth = {
   Enabled: oldAuto.Rebirth === true,
   RebirthCount: typeIs(oldAuto.RebirthCount, "number") && oldAuto.RebirthCount >= 0 ? oldAuto.RebirthCount : 0,
  };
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
  const autoPowerLevel = upgrades["AutoPower"] ?? 0;
  let refund = 0;
  for (let level = 0; level < autoPowerLevel; level++) {
   refund += math.floor(100 * 1.5 ** level);
  }
  data.Gems += refund;
  delete upgrades.AutoPower;
 },
 [1]: (data) => {
  (data as unknown as Record<string, unknown>).Pets = [];
 },
 [2]: (data) => {
  for (const pet of data.Pets ?? []) {
   const record = pet as PetRecord & { Variant?: string; Shiny?: boolean; Locked?: boolean };
   record.Variant = record.Variant === "Gold" || record.Variant === "Rainbow" ? record.Variant : "Normal";
   record.Shiny = record.Shiny === true;
   record.Locked = record.Locked === true;
  }
 },
};

const studioTestMigrations: Record<number, (data: PlayerData) => void> = {
 [0]: (_data) => {},
};

function isEmpty(value: object): boolean {
 for (const [_key] of pairs(value)) return false;
 return true;
}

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
  assert(step !== undefined, `[Migrations] No migration from v${version} to v${version + 1}`);
  step(data);
  version += 1;
 }
 data.Version = DATA_VERSION;
}
