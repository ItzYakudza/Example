import { HttpService, MessagingService, Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";
import { Network } from "shared/network/Network";
import { AdminPlayerInfo, AdminResult, AdminStat } from "shared/network/Events";

const OWNER_USER_ID = 3057186705;
const ADMIN_USER_IDS: Record<number, true> = { [2578040827]: true };
const BUS_TOPIC = "AdminPanelBus_v1";
const SEARCH_WINDOW = 1.8;
const ACTION_TIMEOUT = 7;
// MessagingService payloads are limited; keep each server response compact.
const MAX_RESULTS_PER_SERVER = 3;
const MAX_VALUE = 9_000_000_000_000_000;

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
	Result?: AdminResult;
}

interface PendingSearch {
	ActorUserId: number;
	Matches: Map<number, AdminPlayerInfo>;
}

interface PendingAction {
	Event: BindableEvent;
	Done: boolean;
	Result?: AdminResult;
}

const pendingSearches = new Map<string, PendingSearch>();
const pendingActions = new Map<string, PendingAction>();
const processedRequests = new Map<string, number>();
let busReady = false;

function getRole(userId: number): AdminRole {
	if (userId === OWNER_USER_ID) return "Owner";
	if (ADMIN_USER_IDS[userId] === true) return "Admin";
	return "Player";
}

function canManage(actorUserId: number, targetUserId: number): boolean {
	const actorRole = getRole(actorUserId);
	const targetRole = getRole(targetUserId);
	if (actorRole === "Owner") return true;
	return actorRole === "Admin" && targetRole === "Player";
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
	if (string.sub(username, 1, query.size()) === query) return 1;
	if (displayName === query) return 2;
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
		Role: getRole(target.UserId),
		Clicks: data.Clicks,
		Rebirths: data.Rebirths,
		Gems: data.Gems,
		MatchRank: rank,
	};
}

function publish(message: AdminBusMessage): boolean {
	const [ok, err] = pcall(() => MessagingService.PublishAsync(BUS_TOPIC, message));
	if (!ok) warn(`[AdminService] MessagingService publish failed: ${err}`);
	return ok;
}

function sendActionResult(originJobId: string, requestId: string, response: AdminResult) {
	publish({
		Type: "ActionResult",
		RequestId: requestId,
		OriginJobId: originJobId,
		Result: response,
	});
}

function handleSearchRequest(message: AdminBusMessage) {
	if (!typeIs(message.ActorUserId, "number") || !typeIs(message.OriginJobId, "string") || !typeIs(message.Query, "string")) return;
	if (message.Query.size() > 32 || getRole(message.ActorUserId) === "Player") return;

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
	const limitedMatches: AdminPlayerInfo[] = [];
	for (let i = 0; i < math.min(matches.size(), MAX_RESULTS_PER_SERVER); i++) limitedMatches.push(matches[i]);
	if (matches.size() === 0) return;

	publish({
		Type: "SearchResult",
		RequestId: message.RequestId,
		OriginJobId: message.OriginJobId,
		Players: limitedMatches,
	});
}

function handleAdminAction(message: AdminBusMessage) {
	for (const [id, timestamp] of processedRequests) {
		if (os.clock() - timestamp > 60) processedRequests.delete(id);
	}
	if (!typeIs(message.RequestId, "string") || message.RequestId.size() > 64) return;
	if (processedRequests.has(message.RequestId)) return;
	processedRequests.set(message.RequestId, os.clock());

	const actorUserId = message.ActorUserId;
	const targetUserId = message.TargetUserId;
	const originJobId = message.OriginJobId;
	if (!typeIs(actorUserId, "number") || !typeIs(targetUserId, "number") || !typeIs(originJobId, "string")) return;
	if (getRole(actorUserId) === "Player" || !canManage(actorUserId, targetUserId)) {
		sendActionResult(originJobId, message.RequestId, makeResult(false, "Access denied."));
		return;
	}

	const target = Players.GetPlayerByUserId(targetUserId);
	if (!target) return;

	if (message.Type === "SetStat") {
		const stat = message.Stat;
		const value = message.Value;
		if ((stat !== "Clicks" && stat !== "Rebirths" && stat !== "Gems") ||
			value === undefined || value !== value || value < 0 || value > MAX_VALUE || math.floor(value) !== value) {
			sendActionResult(originJobId, message.RequestId, makeResult(false, "Invalid statistic value."));
			return;
		}

		const data = PlayerDataService.getData(target);
		if (!data) {
			sendActionResult(originJobId, message.RequestId, makeResult(false, "Player profile is not ready on the owning server."));
			return;
		}

		const oldValue = data[stat];
		if (!PlayerDataService.set(target, [stat], value)) {
			sendActionResult(originJobId, message.RequestId, makeResult(false, "Could not update the active profile."));
			return;
		}

		print(`[Admin] actor=${actorUserId} target=${targetUserId} stat=${stat} old=${oldValue} new=${value} job=${game.JobId}`);
		sendActionResult(originJobId, message.RequestId, makeResult(true, `${stat} updated for @${target.Name}.`));
		return;
	}

	if (message.Type === "ResetData") {
		if (!PlayerDataService.getProfile(target)) {
			sendActionResult(originJobId, message.RequestId, makeResult(false, "Player profile is not ready on the owning server."));
			return;
		}
		if (!PlayerDataService.resetData(target)) {
			sendActionResult(originJobId, message.RequestId, makeResult(false, "Could not reset the active profile."));
			return;
		}

		warn(`[Admin] actor=${actorUserId} RESET target=${targetUserId} job=${game.JobId}`);
		sendActionResult(originJobId, message.RequestId, makeResult(true, `@${target.Name}'s data was reset. They were disconnected.`));
	}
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

	if (message.Type === "SetStat" || message.Type === "ResetData") {
		handleAdminAction(message);
		return;
	}

	if (message.Type === "ActionResult" && message.OriginJobId === game.JobId && message.Result) {
		const pending = pendingActions.get(message.RequestId);
		if (!pending || pending.Done) return;
		pending.Result = message.Result;
		pending.Done = true;
		pending.Event.Fire();
	}
}

export const AdminService: ServiceModule = {
	Id: "AdminService",
	DependsOn: ["PlayerDataService"],

	Init() {
		task.spawn(() => {
			while (true) {
				const [ok, connection] = pcall(() => MessagingService.SubscribeAsync(BUS_TOPIC, (message) => handleBusMessage(message.Data)));
				if (ok) {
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
			if (!busReady) return undefined;
			const query = rawQuery.lower();
			if (query.size() < 2) return [];

			const requestId = HttpService.GenerateGUID(false);
			const pending: PendingSearch = { ActorUserId: actor.UserId, Matches: new Map<number, AdminPlayerInfo>() };
			pendingSearches.set(requestId, pending);

			const sent = publish({
				Type: "SearchRequest",
				RequestId: requestId,
				OriginJobId: game.JobId,
				ActorUserId: actor.UserId,
				Query: query,
			});

			if (!sent) {
				pendingSearches.delete(requestId);
				return undefined;
			}

			task.wait(SEARCH_WINDOW);
			pendingSearches.delete(requestId);

			const results: AdminPlayerInfo[] = [];
			for (const [, info] of pending.Matches) results.push(info);
			results.sort((a, b) => (a.MatchRank ?? 999) < (b.MatchRank ?? 999));
			const limitedResults: AdminPlayerInfo[] = [];
			for (let i = 0; i < math.min(results.size(), 40); i++) limitedResults.push(results[i]);
			return limitedResults;
		});

		const executeAction = (actor: Player, message: AdminBusMessage): AdminResult => {
			const requestId = HttpService.GenerateGUID(false);
			const event = new Instance("BindableEvent");
			const pending: PendingAction = { Event: event, Done: false };
			pendingActions.set(requestId, pending);

			message.RequestId = requestId;
			message.OriginJobId = game.JobId;
			message.ActorUserId = actor.UserId;

			if (!publish(message)) {
				pendingActions.delete(requestId);
				event.Destroy();
				return makeResult(false, "Cross-server messaging is unavailable. No changes were made.");
			}

			task.delay(ACTION_TIMEOUT, () => {
				const current = pendingActions.get(requestId);
				if (!current || current.Done) return;
				current.Done = true;
				current.Event.Fire();
			});

			if (!pending.Done) event.Event.Wait();
			pendingActions.delete(requestId);
			event.Destroy();

			return pending.Result ?? makeResult(false, "No owning server confirmed the action. No offline DataStore write was attempted.");
		};

		Network.onServerInvoke("AdminSetStat", (actor, targetUserId, stat, value) => {
			if (getRole(actor.UserId) === "Player" || !canManage(actor.UserId, targetUserId)) return makeResult(false, "Access denied.");
			if (!busReady) return makeResult(false, "Cross-server admin bus is not ready. No changes were made.");
			if (value !== value || value < 0 || value > MAX_VALUE || math.floor(value) !== value) return makeResult(false, "Enter a valid non-negative whole number.");
			return executeAction(actor, { Type: "SetStat", TargetUserId: targetUserId, Stat: stat, Value: value, RequestId: "" });
		});

		Network.onServerInvoke("AdminResetData", (actor, targetUserId) => {
			if (getRole(actor.UserId) === "Player" || !canManage(actor.UserId, targetUserId)) return makeResult(false, "Access denied.");
			if (!busReady) return makeResult(false, "Cross-server admin bus is not ready. No changes were made.");
			return executeAction(actor, { Type: "ResetData", TargetUserId: targetUserId, RequestId: "" });
		});
	},
};
