import type { PlayerData } from "shared/data/PlayerData";

// Permanent arena perks only. No Marketplace products or purchase prompts.
export const TOKEN_PERKS = [
	{ Id: "AutoRebirth", Name: "Auto Rebirth", Cost: 3 },
	{ Id: "AutoRoll", Name: "Auto Roll", Cost: 5 },
	{ Id: "FastRoll", Name: "Fast Roll x2", Cost: 8 },
	{ Id: "MultiRoll", Name: "Triple Roll", Cost: 12 },
	{ Id: "Luck", Name: "Double Luck", Cost: 15 },
	{ Id: "ExtraTeam", Name: "+2 team slots", Cost: 35 },
] as const;
export type GamePassId = (typeof TOKEN_PERKS)[number]["Id"] | "VIP";
export const VIP_GEM_MULTIPLIER = 1.1;

export function isGamePassId(id: string): id is GamePassId {
	return id === "VIP" || TOKEN_PERKS.some(perk => perk.Id === id);
}

export function ownsPass(data: PlayerData, id: GamePassId): boolean {
	return data.GamePasses[id]?.Owned === true;
}

export function grantPass(data: PlayerData, id: GamePassId, giftedBy = 0): void {
	data.GamePasses[id] = { Owned: true, Awarded: giftedBy > 0, GiftedBy: giftedBy, AcquiredAt: os.time() };
}
