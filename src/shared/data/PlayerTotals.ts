import type { PlayerData } from "shared/data/PlayerData";
import { PLAYER_TOTAL_SOURCES } from "shared/config/PlayerTotals";
import type { PlayerTotalKey } from "shared/config/PlayerTotals";

export interface LifetimeTotalChange {
	Key: PlayerTotalKey;
	OldValue: number;
	Value: number;
	Delta: number;
}

/** Applies a positive delta from a source statistic to its configured lifetime total. */
export function addLifetimeTotal(data: PlayerData, source: string, delta: number): LifetimeTotalChange | undefined {
	if (delta <= 0 || delta !== delta || delta >= math.huge) return undefined;

	const key = PLAYER_TOTAL_SOURCES[source as keyof typeof PLAYER_TOTAL_SOURCES];
	if (!key) return undefined;

	const oldValue = data.Totals?.[key] ?? 0;
	const value = oldValue + delta;
	if (value !== value || value >= math.huge) return undefined;

	data.Totals[key] = value;
	return { Key: key, OldValue: oldValue, Value: value, Delta: delta };
}
