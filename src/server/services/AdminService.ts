import { Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { Network } from "shared/network/Network";
import { AdminPlayerInfo, AdminResult, AdminStat } from "shared/network/Events";
import { Path } from "shared/utils/Path";

const OWNER_USER_ID = 3057186705;

/** Server-only allowlist. Never trust a role or target permission sent by a client. */
const ADMIN_USER_IDS: Record<number, true> = {
	[2578040827]: true,
};

type AdminRole = "Owner" | "Admin" | "Player";

function getRole(userId: number): AdminRole {
	if (userId === OWNER_USER_ID) return "Owner";
	if (ADMIN_USER_IDS[userId] === true) return "Admin";
	return "Player";
}

function canManage(actor: Player, target: Player): boolean {
	const actorRole = getRole(actor.UserId);
	const targetRole = getRole(target.UserId);

	if (actorRole === "Owner") return targetRole !== "Owner";
	if (actorRole === "Admin") return targetRole === "Player";
	return false;
}

function result(success: boolean, message: string): AdminResult {
	return { Success: success, Message: message };
}

function getStatPath(stat: AdminStat): Path {
	switch (stat) {
		case "Clicks": return ["Clicks"];
		case "Rebirths": return ["Rebirths"];
		case "Gems": return ["Gems"];
	}
}

export const AdminService: ServiceModule = {
	Id: "AdminService",
	DependsOn: ["PlayerDataService"],

	Init() {
		Network.onServerInvoke("GetAdminPlayers", (actor) => {
			if (getRole(actor.UserId) === "Player") return undefined;

			const entries: AdminPlayerInfo[] = [];
			for (const target of Players.GetPlayers()) {
				if (!canManage(actor, target)) continue;
				const data = PlayerDataService.getData(target);
				if (!data) continue;

				entries.push({
					UserId: target.UserId,
					Name: target.Name,
					DisplayName: target.DisplayName,
					Role: getRole(target.UserId),
					Clicks: data.Clicks,
					Rebirths: data.Rebirths,
					Gems: data.Gems,
				});
			}

			entries.sort((a, b) => a.Name < b.Name ? -1 : a.Name > b.Name ? 1 : 0);
			return entries;
		});

		Network.onServerInvoke("AdminSetStat", (actor, targetUserId, stat, value) => {
			if (getRole(actor.UserId) === "Player") return result(false, "Access denied.");

			const target = Players.GetPlayerByUserId(targetUserId);
			if (!target) return result(false, "Player is no longer in this server.");
			if (!canManage(actor, target)) return result(false, "You cannot manage this player.");

			if (value !== value || value < 0 || value > 9_000_000_000_000_000 || math.floor(value) !== value) {
				return result(false, "Enter a valid non-negative whole number.");
			}

			const path = getStatPath(stat);
			const previous = PlayerDataService.getData(target);
			if (!previous) return result(false, "Player data is not loaded.");

			const oldValue = previous[stat];
			if (!PlayerDataService.set(target, path, value)) return result(false, "Could not update player data.");

			print(`[Admin] ${actor.Name} (${actor.UserId}) changed ${target.Name}'s ${stat}: ${oldValue} -> ${value}`);
			return result(true, `${stat} updated for ${target.Name}.`);
		});

		Network.onServerInvoke("AdminResetData", (actor, targetUserId) => {
			if (getRole(actor.UserId) === "Player") return result(false, "Access denied.");

			const target = Players.GetPlayerByUserId(targetUserId);
			if (!target) return result(false, "Player is no longer in this server.");
			if (!canManage(actor, target)) return result(false, "You cannot reset this player's data.");

			if (!PlayerDataService.resetData(target)) return result(false, "Could not reset player data.");

			warn(`[Admin] ${actor.Name} (${actor.UserId}) RESET DATA for ${target.Name} (${target.UserId})`);
			return result(true, `${target.Name}'s data was reset. They were disconnected.`);
		});
	},
};
