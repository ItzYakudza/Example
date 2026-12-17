import { DataStoreService, HttpService, MessagingService, Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Signal } from "shared/utils/Signal";
import { PlayerDataService } from "server/services/PlayerDataService";
import { Network } from "shared/network/Network";
import { AdminPlayerInfo, AdminResult, AdminStat } from "shared/network/Events";
import { getUpgradeLevel } from "shared/config/Upgrades";
import { rebirthBatchGems } from "shared/config/Economy";
import { addLifetimeTotal } from "shared/data/PlayerTotals";
import { grantPass, GamePassId, isGamePassId, ownsPass } from "shared/config/Monetization";
import { DEFAULT_PLAYER_DATA, PlayerData } from "shared/data/PlayerData";
import { deepCopy } from "shared/utils/DeepCopy";
import { isAdminUser, isOwnerUser } from "shared/config/Admins";

const BUS_TOPIC = "AdminPanelBus_v1";
const ANNOUNCE_TOPIC = "AdminAnnounceBus_v1";
const BAN_STORE = DataStoreService.GetDataStore("AdminBans_v1");
const SEARCH_WINDOW = 1.8;
const ACTION_TIMEOUT = 7;
// MessagingService payloads are limited; keep each server response compact.
const MAX_RESULTS_PER_MESSAGE = 3;

type AdminRole = "Owner" | "Admin" | "Player";

interface AdminBusMessage {
	Type: string;
	RequestId: string;
	OriginJobId?: string;
	ActorUserId?: number;
	Query?: string;
	Players?: AdminPlayerInfo[];
	TargetUserId?: number;
	Stat?: AdminStat;
	Value?: number;
	PassId?: string;
	Reason?: string;
	Result?: AdminResult;
}

interface PendingSearch {
	ActorUserId: number;
	Matches: Map<number, AdminPlayerInfo>;
}

interface PendingAction {
	Event: Signal<[]>;
	Done: boolean;
	Result?: AdminResult;
}

const pendingSearches = new Map<string, PendingSearch>();
const pendingActions = new Map<string, PendingAction>();
interface ProcessedAction {
	Timestamp: number;
	OriginJobId?: string;
	Result?: AdminResult;
}

const processedRequests = new Map<string, ProcessedAction>();
const targetLocks = new Set<number>();
let busReady = false;

function getRole(userId: number): AdminRole {
	if (isOwnerUser(userId)) return "Owner";
	if (isAdminUser(userId)) return "Admin";
	return "Player";
}

function canManage(actorUserId: number, targetUserId: number): boolean {
	const actorRole = getRole(actorUserId);
	const targetRole = getRole(targetUserId);
	if (actorRole === "Owner") return true;
	return actorRole === "Admin" && targetRole !== "Owner";
}

/** Ban/Kick have stricter rules than ordinary admin management. */
function getModerationDenial(actorUserId: number, targetUserId: number): string | undefined {
	if (actorUserId === targetUserId) return "You cannot kick or ban yourself.";

	const actorRole = getRole(actorUserId);
	const targetRole = getRole(targetUserId);
	if (actorRole === "Owner") return undefined;
	if (actorRole === "Admin" && targetRole === "Admin") return "Admins cannot kick or ban other admins.";
	if (actorRole === "Admin" && targetRole === "Owner") return "Admins cannot kick or ban the owner.";
	if (actorRole === "Admin" && targetRole === "Player") return undefined;
	return "Access denied.";
}

function makeResult(success: boolean, message: string): AdminResult {
	return { Success: success, Message: message };
}

function getMatchRank(player: Player, query: string): number | undefined {
	const username = player.Name.lower();
	const displayName = player.DisplayName.lower();
	const [usernameIndex] = string.find(username, query, 1, true);
	const [displayIndex] = string.find(displayName, query, 1, true);

	if (usernameIndex === undefined && displayIndex === undefined) return undefined;
	if (username === query) return 0;
	if (displayName === query) return 1;
	if (string.sub(username, 1, query.size()) === query) return 2;
	if (string.sub(displayName, 1, query.size()) === query) return 3;
	if (usernameIndex !== undefined) return 4 + usernameIndex;
	return 20 + (displayIndex ?? 0);
}

function buildPlayerInfo(actorUserId: number, target: Player, rank: number): AdminPlayerInfo | undefined {
	if (!canManage(actorUserId, target.UserId)) return undefined;
	const data = PlayerDataService.getData(target);
	if (!data) return undefined;

	return {
		UserId: target.UserId,
		Name: target.Name,
		DisplayName: target.DisplayName,
		IsOnline: true,
		Role: getRole(target.UserId),
		Clicks: data.Clicks,
		Rebirths: data.Rebirths,
		Gems: data.Gems,
		MatchRank: rank,
	};
}

function buildOfflinePlayerInfo(actorUserId: number, userId: number, username: string, data: PlayerData, isOnline: boolean): AdminPlayerInfo | undefined {
	if (userId === undefined || !canManage(actorUserId, userId)) return undefined;
	return {
		UserId: userId,
		Name: username,
		DisplayName: username,
		IsOnline: isOnline,
		Role: getRole(userId),
		Clicks: data.Clicks,
		Rebirths: data.Rebirths,
		Gems: data.Gems,
		MatchRank: 0,
	};
}

function findExactProfile(actorUserId: number, query: string): AdminPlayerInfo | undefined {
	if (query.size() < 3) return undefined;

	let userId: number | undefined;
	let username = query;
	const numericId = tonumber(query);
	if (numericId !== undefined && numericId > 0 && numericId < 2 ** 53 && math.floor(numericId) === numericId) {
		userId = numericId;
		username = query;
	} else {
		const [resolved, resolvedId] = pcall(() => Players.GetUserIdFromNameAsync(query));
		if (!resolved || !typeIs(resolvedId, "number")) return undefined;
		userId = resolvedId;
	}
	if (!canManage(actorUserId, userId)) return undefined;
	const snapshot = PlayerDataService.getOfflinePlayerData(userId);
	if (!snapshot) return undefined;
	return buildOfflinePlayerInfo(actorUserId, userId, username, snapshot.Data, snapshot.IsOnline);
}

function getLocalPlayers(actorUserId: number, query: string): AdminPlayerInfo[] {
	const matches: AdminPlayerInfo[] = [];
	for (const target of Players.GetPlayers()) {
		let rank = 999;
		if (query.size() > 0) {
			const matchRank = getMatchRank(target, query);
			if (matchRank === undefined) continue;
			rank = matchRank;
		}
		const info = buildPlayerInfo(actorUserId, target, rank);
		if (info) matches.push(info);
	}
	if (query.size() > 0) {
		matches.sort((a, b) => (a.MatchRank ?? 999) < (b.MatchRank ?? 999));
	} else {
		matches.sort((a, b) => a.Name.lower() < b.Name.lower());
	}
	return matches;
}

function publish(message: AdminBusMessage): boolean {
	const [ok, err] = pcall(() => MessagingService.PublishAsync(BUS_TOPIC, message));
	if (!ok) warn(`[AdminService] MessagingService publish failed: ${err}`);
	return ok;
}

function publishWithRetry(message: AdminBusMessage): boolean {
	for (let attempt = 1; attempt <= 3; attempt++) {
		if (publish(message)) return true;
		task.wait(0.2 * attempt);
	}
	return false;
}

function sendActionResult(originJobId: string, requestId: string, response: AdminResult) {
	publishWithRetry({
		Type: "ActionResult",
		RequestId: requestId,
		OriginJobId: originJobId,
		Result: response,
	});
}

function handleSearchRequest(message: AdminBusMessage) {
	if (!typeIs(message.ActorUserId, "number") || !typeIs(message.OriginJobId, "string") || !typeIs(message.Query, "string")) return;
	if (message.Query.size() > 32 || getRole(message.ActorUserId) === "Player") return;
	if (message.OriginJobId === game.JobId) return;

	const rawQuery = message.Query.lower();
	const query = string.sub(rawQuery, 1, 1) === "@" ? string.sub(rawQuery, 2) : rawQuery;
	if (query.size() < 2) return;
	const matches: AdminPlayerInfo[] = [];
	for (const target of Players.GetPlayers()) {
		const rank = getMatchRank(target, query);
		if (rank === undefined) continue;
		const info = buildPlayerInfo(message.ActorUserId, target, rank);
		if (info) matches.push(info);
	}

	matches.sort((a, b) => (a.MatchRank ?? 999) < (b.MatchRank ?? 999));
	if (matches.size() === 0) return;

	// Keep each MessagingService payload small, but send every matching player.
	for (let start = 0; start < matches.size(); start += MAX_RESULTS_PER_MESSAGE) {
		const chunk: AdminPlayerInfo[] = [];
		for (let i = start; i < math.min(start + MAX_RESULTS_PER_MESSAGE, matches.size()); i++) {
			chunk.push(matches[i]);
		}
		publishWithRetry({
			Type: "SearchResult",
			RequestId: message.RequestId,
			OriginJobId: message.OriginJobId,
			Players: chunk,
		});
	}
}

function performAdminAction(actorUserId: number, target: Player, message: AdminBusMessage): AdminResult {
	if (message.Type === "Kick" || message.Type === "Ban") {
		const denial = getModerationDenial(actorUserId, target.UserId);
		if (denial) return makeResult(false, denial);
	}
	if (!canManage(actorUserId, target.UserId)) return makeResult(false, "Access denied.");

	if (message.Type === "SetStat") {
		const stat = message.Stat;
		const value = message.Value;
		if ((stat !== "Clicks" && stat !== "Rebirths" && stat !== "Gems") ||
			value === undefined || value !== value || value < 0 || value >= math.huge || math.floor(value) !== value) {
			return makeResult(false, "Invalid statistic value.");
		}

		const data = PlayerDataService.getData(target);
		if (!data) return makeResult(false, "Player profile is not ready on the owning server.");

		const oldValue = data[stat];
		let awardedGems = 0;

		if (stat === "Rebirths" && value > oldValue) {
			const addedRebirths = value - oldValue;
			awardedGems = rebirthBatchGems(oldValue, addedRebirths, getUpgradeLevel(data, "GemBoost"), ownsPass(data, "VIP"));
			if (!PlayerDataService.incrementMany(target, [
				[["Rebirths"], addedRebirths],
				[["Gems"], awardedGems],
			])) {
				return makeResult(false, "Could not update rebirths and gem rewards.");
			}
		} else if (!PlayerDataService.set(target, [stat], value)) {
			return makeResult(false, "Could not update the active profile.");
		}

		print(`[Admin] actor=${actorUserId} target=${target.UserId} stat=${stat} old=${oldValue} new=${value} gemsAwarded=${awardedGems} job=${game.JobId}`);
		return makeResult(true, stat === "Rebirths" && awardedGems > 0
			? `Rebirths updated for @${target.Name}; ${awardedGems} gems awarded.`
			: `${stat} updated for @${target.Name}.`);
	}

	if (message.Type === "ResetData") {
		if (!PlayerDataService.getProfile(target)) return makeResult(false, "Player profile is not ready on the owning server.");
		if (!PlayerDataService.resetData(target)) return makeResult(false, "Could not reset the active profile.");

		warn(`[Admin] actor=${actorUserId} RESET target=${target.UserId} job=${game.JobId}`);
		return makeResult(true, `@${target.Name}'s data was reset. They were disconnected.`);
	}

	if (message.Type === "GrantGamePass") {
		if (!isGamePassId(message.PassId ?? "")) return makeResult(false, "Unknown Game Pass.");
		const data = PlayerDataService.getData(target);
		if (!data) return makeResult(false, "Player profile is not ready on the owning server.");
		const passId = message.PassId as GamePassId;
		if (data.GamePasses[passId]?.Owned) return makeResult(false, `@${target.Name} already owns this Game Pass.`);
		const grantData = { ...data, GamePasses: { ...data.GamePasses } };
		grantPass(grantData, passId, actorUserId);
		if (!PlayerDataService.set(target, ["GamePasses", passId], grantData.GamePasses[passId])) return makeResult(false, "Could not save the Game Pass grant.");
		warn(`[Admin] actor=${actorUserId} GRANT_PASS=${passId} target=${target.UserId} job=${game.JobId}`);
		return makeResult(true, `${passId} granted to @${target.Name}.`);
	}

	if (message.Type === "Kick") {
		const reason = message.Reason && message.Reason.size() > 0 ? message.Reason : "Removed by an administrator.";
		target.Kick(reason);
		warn(`[Admin] actor=${actorUserId} KICK target=${target.UserId} job=${game.JobId}`);
		return makeResult(true, `@${target.Name} was kicked.`);
	}

	if (message.Type === "Ban") {
		const reason = message.Reason && message.Reason.size() > 0 ? message.Reason : "Banned by an administrator.";
		const [saved, saveError] = pcall(() => BAN_STORE.SetAsync(tostring(target.UserId), { Reason: reason, By: actorUserId, At: os.time() }));
		if (!saved) { warn(`[AdminService] Ban persistence failed for ${target.UserId}: ${saveError}`); return makeResult(false, "Ban could not be saved. Player was not kicked."); }
		target.Kick(`Banned: ${reason}`);
		warn(`[Admin] actor=${actorUserId} BAN target=${target.UserId} job=${game.JobId}`);
		return makeResult(true, `@${target.Name} was permanently banned.`);
	}
	return makeResult(false, "Unknown administrative operation.");
}

function performOfflineAdminAction(actorUserId: number, targetUserId: number, message: AdminBusMessage): AdminResult {
	if (message.Type === "Kick" || message.Type === "Ban") {
		const denial = getModerationDenial(actorUserId, targetUserId);
		if (denial) return makeResult(false, denial);
	}
	if (!canManage(actorUserId, targetUserId)) return makeResult(false, "Access denied.");
	if (message.Type === "Kick") return makeResult(false, "This player is already offline.");
	if (message.Type === "Ban") {
		const reason = message.Reason && message.Reason.size() > 0 ? message.Reason : "Banned by an administrator.";
		const [saved, saveError] = pcall(() => BAN_STORE.SetAsync(tostring(targetUserId), { Reason: reason, By: actorUserId, At: os.time() }));
		if (!saved) { warn(`[AdminService] Offline ban failed for ${targetUserId}: ${saveError}`); return makeResult(false, "Ban could not be saved."); }
		warn(`[Admin] actor=${actorUserId} BAN_OFFLINE target=${targetUserId} job=${game.JobId}`);
		return makeResult(true, `UserId ${targetUserId} was permanently banned.`);
	}

	let rejection = "Offline profile update failed.";
	const result = PlayerDataService.editOfflineProfile(targetUserId, (data) => {
		if (message.Type === "SetStat") {
			const stat = message.Stat;
			const value = message.Value;
			if ((stat !== "Clicks" && stat !== "Rebirths" && stat !== "Gems") ||
				value === undefined || value !== value || value < 0 || math.floor(value) !== value) {
				rejection = "Invalid statistic value.";
				return false;
			}
			if (stat === "Rebirths" && value > data.Rebirths) {
				const added = value - data.Rebirths;
				const gems = rebirthBatchGems(data.Rebirths, added, getUpgradeLevel(data, "GemBoost"), ownsPass(data, "VIP"));
				data.Rebirths = value;
				data.Gems += gems;
				addLifetimeTotal(data, "Gems", gems);
				rejection = gems > 0 ? `Rebirths updated; ${gems} gems awarded.` : "Rebirths updated.";
			} else {
				const oldValue = data[stat];
				data[stat] = value;
				addLifetimeTotal(data, stat, value - oldValue);
				rejection = `${stat} updated.`;
			}
			return true;
		}

		if (message.Type === "GrantGamePass") {
			if (!isGamePassId(message.PassId ?? "")) { rejection = "Unknown Game Pass."; return false; }
			const passId = message.PassId as GamePassId;
			if (data.GamePasses[passId]?.Owned) { rejection = `Player already owns ${passId}.`; return false; }
			grantPass(data, passId, actorUserId);
			rejection = `${passId} granted to offline player.`;
			return true;
		}

		if (message.Type === "ResetData") {
			const defaults = deepCopy(DEFAULT_PLAYER_DATA);
			for (const [key, value] of pairs(defaults as unknown as object)) {
				(data as unknown as Record<string, unknown>)[key as string] = deepCopy(value);
			}
			rejection = "Offline player data was reset.";
			return true;
		}

		rejection = "Unsupported offline operation.";
		return false;
	});

	if (result === "Success") return makeResult(true, rejection);
	if (result === "NotFound") return makeResult(false, "No saved ProfileStore data exists for this UserId.");
	if (result === "Online") return makeResult(false, "Player became active on another server. No offline changes were made.");
	if (result === "Busy") return makeResult(false, "Profile session is busy. Try again shortly.");
	return makeResult(false, rejection);
}

function handleAdminAction(message: AdminBusMessage) {
	for (const [id, processed] of processedRequests) {
		if (os.clock() - processed.Timestamp > 60) processedRequests.delete(id);
	}
	if (!typeIs(message.RequestId, "string") || message.RequestId.size() > 64) return;

	const previous = processedRequests.get(message.RequestId);
	if (previous) {
		if (previous.Result && previous.OriginJobId) sendActionResult(previous.OriginJobId, message.RequestId, previous.Result);
		return;
	}

	const actorUserId = message.ActorUserId;
	const targetUserId = message.TargetUserId;
	const originJobId = message.OriginJobId;
	if (!typeIs(actorUserId, "number") || !typeIs(targetUserId, "number") || !typeIs(originJobId, "string")) return;
	const moderationDenial = (message.Type === "Kick" || message.Type === "Ban")
		? getModerationDenial(actorUserId, targetUserId)
		: undefined;
	if (moderationDenial || getRole(actorUserId) === "Player" || !canManage(actorUserId, targetUserId)) {
		const denied = makeResult(false, moderationDenial ?? "Access denied.");
		processedRequests.set(message.RequestId, { Timestamp: os.clock(), OriginJobId: originJobId, Result: denied });
		sendActionResult(originJobId, message.RequestId, denied);
		return;
	}

	const target = Players.GetPlayerByUserId(targetUserId);
	if (!target) return;

	if (targetLocks.has(targetUserId)) {
		const busy = makeResult(false, "Another administrative operation is already running for this player.");
		sendActionResult(originJobId, message.RequestId, busy);
		return;
	}

	processedRequests.set(message.RequestId, { Timestamp: os.clock(), OriginJobId: originJobId });
	targetLocks.add(targetUserId);
	const [ok, rawResult] = pcall(() => performAdminAction(actorUserId, target, message));
	targetLocks.delete(targetUserId);

	const response = ok
		? rawResult as AdminResult
		: makeResult(false, "The owning server encountered an error. No further action was attempted.");
	if (!ok) warn(`[AdminService] Action failed for target ${targetUserId}: ${rawResult}`);

	processedRequests.set(message.RequestId, {
		Timestamp: os.clock(),
		OriginJobId: originJobId,
		Result: response,
	});
	sendActionResult(originJobId, message.RequestId, response);
}
function handleBusMessage(raw: unknown) {
	if (!typeIs(raw, "table")) return;
	const message = raw as AdminBusMessage;
	if (!typeIs(message.Type, "string") || !typeIs(message.RequestId, "string") || message.RequestId.size() > 64) return;

	if (message.Type === "SearchRequest") {
		handleSearchRequest(message);
		return;
	}

	if (message.Type === "SearchResult") {
		if (message.OriginJobId !== game.JobId || !message.Players) return;
		const pending = pendingSearches.get(message.RequestId);
		if (!pending) return;
		for (const info of message.Players) {
			if (typeIs(info.UserId, "number") && info.Role === getRole(info.UserId) && canManage(pending.ActorUserId, info.UserId)) {
				pending.Matches.set(info.UserId, info);
			}
		}
		return;
	}

	if (message.Type === "SetStat" || message.Type === "ResetData" || message.Type === "GrantGamePass" || message.Type === "Kick" || message.Type === "Ban") {
		handleAdminAction(message);
		return;
	}

	if (message.Type === "ActionResult" && message.OriginJobId === game.JobId && message.Result) {
		const pending = pendingActions.get(message.RequestId);
		if (!pending || pending.Done) return;
		pending.Result = message.Result;
		pending.Done = true;
		pending.Event.fire();
	}
}

let lifecycle = new Connector();
const playerScopes = new Map<Player, Connector>();

export const AdminService: ServiceModule = {
	Id: "AdminService",
	DependsOn: ["PlayerDataService"],

	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		lifecycle.spawn(() => {
			while (lifecycle.isConnected()) {
				const [ok, connection] = pcall(() => MessagingService.SubscribeAsync(BUS_TOPIC, (message) => handleBusMessage(message.Data)));
				if (ok) {
					lifecycle.own(connection as RBXScriptConnection);
					busReady = true;
					print("[AdminService] Cross-server admin bus subscribed.");
					break;
				}
				warn(`[AdminService] MessagingService subscribe failed: ${connection}`);
				task.wait(15);
			}
		});

		Network.onServerInvoke("SearchAdminPlayers", (actor, rawQuery) => {
			if (getRole(actor.UserId) === "Player") return undefined;
			const raw = rawQuery.lower();
			const [trimmed] = string.gsub(raw, "^%s*(.-)%s*$", "%1");
			const query = string.sub(trimmed, 1, 1) === "@" ? string.sub(trimmed, 2) : trimmed;
			if (query.size() > 32) return undefined;

			// Return local results immediately. Only query MessagingService when this server has no match.
			const localResults = getLocalPlayers(actor.UserId, query);
			if (localResults.size() > 0 || query.size() === 0 || query.size() < 2) return localResults;
			if (!busReady) {
				const offlineMatch = findExactProfile(actor.UserId, query);
				return offlineMatch ? [offlineMatch] : [];
			}

			const requestId = HttpService.GenerateGUID(false);
			const pending: PendingSearch = { ActorUserId: actor.UserId, Matches: new Map<number, AdminPlayerInfo>() };
			pendingSearches.set(requestId, pending);

			const sent = publishWithRetry({
				Type: "SearchRequest",
				RequestId: requestId,
				OriginJobId: game.JobId,
				ActorUserId: actor.UserId,
				Query: query,
			});

			if (!sent) {
				pendingSearches.delete(requestId);
				const offlineMatch = findExactProfile(actor.UserId, query);
				return offlineMatch ? [offlineMatch] : [];
			}

			task.wait(SEARCH_WINDOW);
			pendingSearches.delete(requestId);

			const results: AdminPlayerInfo[] = [];
			for (const [, info] of pending.Matches) results.push(info);
			results.sort((a, b) => (a.MatchRank ?? 999) < (b.MatchRank ?? 999));
			if (results.size() > 0) {
				const limitedResults: AdminPlayerInfo[] = [];
				for (let i = 0; i < math.min(results.size(), 200); i++) limitedResults.push(results[i]);
				return limitedResults;
			}

			// Roblox can resolve an exact username to UserId; ProfileStore then tells us
			// whether that saved player is offline or has an active session elsewhere.
			const offlineMatch = findExactProfile(actor.UserId, query);
			return offlineMatch ? [offlineMatch] : [];
		});

		const executeAction = (actor: Player, message: AdminBusMessage): AdminResult => {
			const targetUserId = message.TargetUserId;
			if (targetUserId === undefined) return makeResult(false, "Invalid target UserId.");
			if (message.Type === "Kick" || message.Type === "Ban") {
				const denial = getModerationDenial(actor.UserId, targetUserId);
				if (denial) return makeResult(false, denial);
			}

			// The current server is authoritative for its own players: never publish an action
			// and wait for our own MessagingService subscription.
			const localTarget = Players.GetPlayerByUserId(targetUserId);
			if (localTarget) {
				if (targetLocks.has(targetUserId)) return makeResult(false, "Another administrative operation is already running for this player.");
				targetLocks.add(targetUserId);
				const [ok, rawResult] = pcall(() => performAdminAction(actor.UserId, localTarget, message));
				targetLocks.delete(targetUserId);
				if (!ok) {
					warn(`[AdminService] Local action failed for ${targetUserId}: ${rawResult}`);
					return makeResult(false, "Local server failed to complete the action.");
				}
				return rawResult as AdminResult;
			}

			// A saved profile with no active ProfileStore session is genuinely offline.
			// Edit it through a short exclusive session on this server.
			const snapshot = PlayerDataService.getOfflinePlayerData(targetUserId);
			if (snapshot && !snapshot.IsOnline) {
				if (targetLocks.has(targetUserId)) return makeResult(false, "Another administrative operation is already running for this player.");
				targetLocks.add(targetUserId);
				const [ok, rawResult] = pcall(() => performOfflineAdminAction(actor.UserId, targetUserId, message));
				targetLocks.delete(targetUserId);
				if (!ok) {
					warn(`[AdminService] Offline action failed for ${targetUserId}: ${rawResult}`);
					return makeResult(false, "Offline profile operation failed.");
				}
				return rawResult as AdminResult;
			}

			if (!busReady) {
				return makeResult(false, snapshot?.IsOnline
					? "Player is active on another server, but cross-server messaging is unavailable."
					: "Cross-server messaging is unavailable. No changes were made.");
			}

			const requestId = HttpService.GenerateGUID(false);
			const event = new Signal<[]>();
			const pending: PendingAction = { Event: event, Done: false };
			pendingActions.set(requestId, pending);
			message.RequestId = requestId;
			message.OriginJobId = game.JobId;
			message.ActorUserId = actor.UserId;

			if (!publishWithRetry(message)) {
				pendingActions.delete(requestId);
				event.clear();
				return makeResult(false, "Cross-server messaging is unavailable. No changes were made.");
			}

			pending.Event.Wait(ACTION_TIMEOUT, undefined, () => !pending.Done);
			pendingActions.delete(requestId);
			return pending.Result ?? makeResult(false, "The owning server did not confirm the action. No offline write was attempted.");
		};

		Network.onServerInvoke("AdminSetStat", (actor, targetUserId, stat, value) => {
			if (getRole(actor.UserId) === "Player" || !canManage(actor.UserId, targetUserId)) return makeResult(false, "Access denied.");
			if (value !== value || value < 0 || value >= math.huge || math.floor(value) !== value) return makeResult(false, "Enter a valid non-negative whole number.");
			return executeAction(actor, { Type: "SetStat", TargetUserId: targetUserId, Stat: stat, Value: value, RequestId: "" });
		});

		Network.onServerInvoke("AdminResetData", (actor, targetUserId) => {
			if (getRole(actor.UserId) === "Player" || !canManage(actor.UserId, targetUserId)) return makeResult(false, "Access denied.");
			return executeAction(actor, { Type: "ResetData", TargetUserId: targetUserId, RequestId: "" });
		});
		Network.onServerInvoke("AdminGrantGamePass", (actor, targetUserId, passId) => {
			if (getRole(actor.UserId) === "Player" || !canManage(actor.UserId, targetUserId)) return makeResult(false, "Access denied.");
			return executeAction(actor, { Type: "GrantGamePass", TargetUserId: targetUserId, PassId: passId, RequestId: "" });
		});
		Network.onServerInvoke("AdminKick", (actor, targetUserId, reason) => {
			const denial = getModerationDenial(actor.UserId, targetUserId);
			if (denial) return makeResult(false, denial);
			return executeAction(actor, { Type: "Kick", TargetUserId: targetUserId, Reason: reason, RequestId: "" });
		});
		Network.onServerInvoke("AdminBan", (actor, targetUserId, reason) => {
			const denial = getModerationDenial(actor.UserId, targetUserId);
			if (denial) return makeResult(false, denial);
			return executeAction(actor, { Type: "Ban", TargetUserId: targetUserId, Reason: reason, RequestId: "" });
		});
		Network.onServerInvoke("AdminUnban", (actor, targetUserId) => {
			if (getRole(actor.UserId) === "Player" || !canManage(actor.UserId, targetUserId)) return makeResult(false, "Access denied.");
			const [ok, err] = pcall(() => BAN_STORE.RemoveAsync(tostring(targetUserId)));
			if (!ok) { warn(`[AdminService] Unban failed for ${targetUserId}: ${err}`); return makeResult(false, "Could not remove the ban."); }
			warn(`[Admin] actor=${actor.UserId} UNBAN target=${targetUserId}`);
			return makeResult(true, `Ban removed for UserId ${targetUserId}.`);
		});
		Network.onServerInvoke("AdminAnnounce", (actor, rawMessage) => {
			if (getRole(actor.UserId) === "Player") return makeResult(false, "Access denied.");
			const [trimmed] = string.gsub(rawMessage, "^%s*(.-)%s*$", "%1");
			if (trimmed.size() === 0 || trimmed.size() > 180) return makeResult(false, "Announcement must be 1–180 characters.");
			const packet = { AdminName: actor.DisplayName + " (@" + actor.Name + ")", Message: trimmed, SentAt: os.time(), OriginJobId: game.JobId };
			// Deliver locally first; MessagingService only fans out to other servers.
			Network.fireAllClients("Announce", packet.AdminName, packet.Message);
			const [ok, err] = pcall(() => MessagingService.PublishAsync(ANNOUNCE_TOPIC, packet));
			if (!ok) {
				warn(`[AdminService] Announcement fan-out failed: ${err}`);
				return makeResult(false, "Announcement shown on this server, but global delivery failed.");
			}
			warn(`[Admin] actor=${actor.UserId} ANNOUNCE length=${trimmed.size()}`);
			return makeResult(true, "Announcement sent to all servers.");
	});
	},

	Destroy() {
		lifecycle.dispose();
		for (const [, scope] of playerScopes) scope.dispose();
		playerScopes.clear();
		lifecycle = new Connector();
		busReady = false;
	},

	PlayerAdded(player: Player) {
		playerScopes.get(player)?.dispose();
		const scope = lifecycle.child();
		playerScopes.set(player, scope);
		scope.spawn(() => {
			try {
				const userId = player.UserId;
				const key = tostring(userId);
				const [ok, record] = pcall(() => BAN_STORE.GetAsync(key));
				if (!scope.isConnected()) return;
				if (!ok) { warn(`[AdminService] Could not verify ban for ${userId}: ${record}`); return; }
				if (record === undefined || !player.IsDescendantOf(Players)) return;

				// The owner is protected from legacy or accidental bans.
				if (isOwnerUser(userId)) {
					const [removed, removeError] = pcall(() => BAN_STORE.RemoveAsync(key));
					if (removed) warn("[AdminService] Removed an existing ban from the owner account on join.");
					else warn(`[AdminService] Could not clear the owner's ban record: ${removeError}`);
					return;
				}

				const ban = record as { Reason?: string };
				player.Kick(`You are banned. ${ban.Reason ?? "No reason provided."}`);
			} finally {
				if (playerScopes.get(player) === scope) playerScopes.delete(player);
				scope.dispose();
			}
		});
	},

	PlayerRemoving(player: Player) {
		playerScopes.get(player)?.dispose();
		playerScopes.delete(player);
	},
};
