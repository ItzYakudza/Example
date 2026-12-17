import { DataStoreService, Players, RunService, UserService, Workspace } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Signal } from "shared/utils/Signal";
import { PlayerDataService } from "./PlayerDataService";
import { PlayerService } from "./PlayerService";
import { BigNum } from "shared/utils/BigNum";
import { formatCompact } from "shared/utils/FormatNumber";
import { formatTime } from "shared/utils/FormatTime";
import { Network } from "shared/network/Network";
import { LEADERBOARD_DEFINITIONS, LEADERBOARD_USER_ID_BLACKLIST } from "shared/config/Leaderboards";
import type { LeaderboardKey } from "shared/config/Leaderboards";
import type { LeaderboardEntry, LeaderboardSnapshot } from "shared/network/Events";

type BoardKey = LeaderboardKey;
type LeaderboardValues = Record<BoardKey, string>;

interface PlayerStats {
	Values: LeaderboardValues;
	Dirty: boolean;
	Loaded: boolean;
	Revision: number;
	Saving: boolean;
	SaveFinished: Signal<[]>;
}

type SaveResult = "Saved" | "Clean" | "Busy" | "Failed" | "TimedOut";

const BOARD_DEFINITIONS = LEADERBOARD_DEFINITIONS;
const EMPTY_VALUES = (): LeaderboardValues => ({
	TotalClicks: "0", TotalGems: "0", Rebirths: "0", OpenedEggs: "0", Playtime: "0",
});
const SAVE_INTERVAL = 60;
const REFRESH_INTERVAL = 60;
const LEADERBOARD_SIZE = 100;
const ORDERED_SCORE_SCALE = 1_000_000_000;

const STORE_SUFFIX = RunService.IsStudio() ? "Studio" : "Production";
const orderedStores: Record<BoardKey, OrderedDataStore> = {
	TotalClicks: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_TotalClicks_" + STORE_SUFFIX + "_v3"),
	TotalGems: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_TotalGems_" + STORE_SUFFIX + "_v3"),
	Rebirths: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_Rebirths_" + STORE_SUFFIX + "_v3"),
	OpenedEggs: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_OpenedEggs_" + STORE_SUFFIX + "_v3"),
	Playtime: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_Playtime_" + STORE_SUFFIX + "_v3"),
};
const playerStats = new Map<Player, PlayerStats>();
let lifecycle = new Connector();
let saveInProgress = false;
const saveQueueSignal = new Signal<[]>();
let boardsFolder: Folder | undefined;
let closeHandlerBound = false;
const cachedBoards: LeaderboardSnapshot = { TotalClicks: [], TotalGems: [], Rebirths: [], OpenedEggs: [], Playtime: [] };

function isBlacklistedUserId(userId: number): boolean {
	return !RunService.IsStudio() && LEADERBOARD_USER_ID_BLACKLIST.includes(userId);
}

function keyFor(player: Player): string {
	return tostring(player.UserId);
}

function createBoard(definition: (typeof BOARD_DEFINITIONS)[number], index: number, origin: Vector3): Part {
	const part = new Instance("Part");
	part.Name = definition.Key;
	part.Anchored = true;
	part.CanCollide = true;
	part.Material = Enum.Material.SmoothPlastic;
	part.Color = Color3.fromRGB(24, 27, 40);
	part.Size = new Vector3(12, 9, 0.6);
	const column = index % 3;
	const row = math.floor(index / 3);
	part.CFrame = new CFrame(origin.X + (column - 1) * 13, origin.Y + 5, origin.Z + row * 10);
	part.Parent = boardsFolder;
	return part;
}

function setLeaderboardValue(stats: PlayerStats, key: BoardKey, value: string) {
	if (stats.Values[key] === value) return;
	stats.Values[key] = value;
	stats.Dirty = true;
	stats.Revision++;
}

function readValues(player: Player, stats: PlayerStats) {
	const data = PlayerDataService.getData(player);
	if (!data) return;
	setLeaderboardValue(stats, "TotalClicks", tostring(PlayerDataService.getTotal(player, "Clicks")));
	setLeaderboardValue(stats, "TotalGems", tostring(PlayerDataService.getTotal(player, "Gems")));
	setLeaderboardValue(stats, "OpenedEggs", tostring(data.OpenedEggs ?? 0));
	setLeaderboardValue(stats, "Rebirths", tostring(data.Rebirths));
	setLeaderboardValue(stats, "Playtime", tostring(data.Playtime));
}

/** Serialize all leaderboard OrderedDataStore writes to avoid filling the shared write queue. */
function acquireSaveSlot(deadline: number): boolean {
	while (saveInProgress) {
		const remaining = deadline === math.huge ? undefined : math.max(0, deadline - os.clock());
		if (remaining === 0) return false;
		saveQueueSignal.Wait(remaining, undefined, () => saveInProgress);
		if (deadline !== math.huge && os.clock() >= deadline && saveInProgress) return false;
	}
	saveInProgress = true;
	return true;
}

function releaseSaveSlot() {
	saveInProgress = false;
	saveQueueSignal.fire();
}

/** Waits for any active save, then writes the latest snapshot once. */
function flushPlayer(player: Player, stats: PlayerStats, deadline = math.huge): boolean {
	let passes = 0;
	while (passes < 2) {
		if (deadline !== math.huge && os.clock() >= deadline) return false;
		if (stats.Saving) {
			const remaining = deadline === math.huge ? undefined : math.max(0, deadline - os.clock());
			stats.SaveFinished.Wait(remaining, undefined, () => stats.Saving);
			if (stats.Saving) return false;
		}

		readValues(player, stats);
		if (!stats.Dirty) return true;

		const result = savePlayer(player, stats, deadline);
		if (result === "Clean") return true;
		if (result === "Saved") {
			passes++;
			continue;
		}
		if (result === "Busy") continue;
		return false;
	}

	readValues(player, stats);
	return !stats.Dirty && !stats.Saving;
}

function loadPlayer(player: Player) {
	if (isBlacklistedUserId(player.UserId)) return;
	const stats = playerStats.get(player);
	if (!stats || !PlayerDataService.getData(player)) return;

	readValues(player, stats);
	stats.Loaded = true;
	stats.Dirty = true;
}

/** OrderedDataStore only accepts integer values. Log encoding preserves order without a fixed score cap. */
function toOrderedScore(raw: string): number {
	const value = tonumber(raw) ?? 0;
	if (!(value > 0) || value !== value || value >= math.huge) return 0;
	return math.max(1, math.floor(math.log10(value) * ORDERED_SCORE_SCALE + 0.5) + 1);
}

/** Reconstructs a close display approximation; the profile retains the original full value. */
function fromOrderedScore(score: number): number {
	if (score === 0 || score !== score) return 0;
	return 10 ** ((score - 1) / ORDERED_SCORE_SCALE);
}

function savePlayer(player: Player, stats = playerStats.get(player), deadline = math.huge): SaveResult {
	if (isBlacklistedUserId(player.UserId) || !stats || !stats.Loaded || PlayerDataService.usingMock) return "Clean";
	if (stats.Saving) return "Busy";
	if (!acquireSaveSlot(deadline)) return "TimedOut";

	stats.Saving = true;
	let result: SaveResult = "Clean";
	let revision = stats.Revision;
	let shouldClearDirty = false;
	try {
		// Read again after acquiring the global slot: another request may have
		// changed this player's data while this save waited in the queue.
		readValues(player, stats);
		if (!stats.Dirty) return "Clean";

		revision = stats.Revision;
		const snapshot: LeaderboardValues = { ...stats.Values };
		let allSaved = true;
		for (const definition of BOARD_DEFINITIONS) {
			const score = toOrderedScore(snapshot[definition.Key]);
			const [ok, err] = pcall(() => orderedStores[definition.Key].SetAsync(keyFor(player), score));
			if (!ok) {
				allSaved = false;
				warn("[Leaderboards] Failed to save " + definition.Key + " for " + player.Name + ": " + tostring(err));
			}
		}

		shouldClearDirty = allSaved;
		result = allSaved ? "Saved" : "Failed";
	} finally {
		// A value may have changed while SetAsync yielded. Keep it dirty for a
		// follow-up pass instead of losing that update.
		readValues(player, stats);
		if (shouldClearDirty && stats.Revision === revision) stats.Dirty = false;
		stats.Saving = false;
		stats.SaveFinished.fire();
		releaseSaveSlot();
	}
	return result;
}

function formatBoardValue(key: BoardKey, score: number): string {
	const raw = fromOrderedScore(score);
	if (key === "Playtime") return formatTime(math.floor(math.max(0, raw)), { style: "units", trimLeadingZeros: true });
	return formatCompact(BigNum.from(tostring(raw)));
}

function refreshBoard(definition: (typeof BOARD_DEFINITIONS)[number]) {
	if (PlayerDataService.usingMock) return;
	const [ok, pages] = pcall(() => orderedStores[definition.Key].GetSortedAsync(false, LEADERBOARD_SIZE));
	if (!ok || !pages) return;
	const entries: LeaderboardEntry[] = [];

	// Keep reading sorted pages until the public board is full. This allows
	// excluded accounts to be skipped without leaving empty slots at the bottom.
	while (entries.size() < LEADERBOARD_SIZE) {
		for (const item of pages.GetCurrentPage()) {
			const userId = tonumber(item.key);
			if (!userId || isBlacklistedUserId(userId)) continue;

			let username = "Player " + item.key;
			const online = Players.GetPlayerByUserId(userId);
			if (online) username = online.Name;
			else {
				const [userOk, users] = pcall(() => UserService.GetUserInfosByUserIdsAsync([userId]));
				if (userOk && users[0]) username = users[0].Username;
			}
			entries.push({ Name: username, Value: formatBoardValue(definition.Key, tonumber(item.value) ?? 0) });
			if (entries.size() >= LEADERBOARD_SIZE) break;
		}

		if (entries.size() >= LEADERBOARD_SIZE || pages.IsFinished) break;
		const [advanceOk, advanceError] = pcall(() => pages.AdvanceToNextPageAsync());
		if (!advanceOk) {
			warn("[Leaderboards] Failed to advance " + definition.Key + " page: " + tostring(advanceError));
			break;
		}
	}

	cachedBoards[definition.Key] = entries;
	Network.fireAllClients("LeaderboardsUpdate", definition.Key, entries);
}

export const LeaderboardsService = {
	Id: "LeaderboardsService",
	DependsOn: ["PlayerDataService", "PlayerService"],

	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		Network.onServerInvoke("GetLeaderboards", () => cachedBoards);
		lifecycle.add(PlayerService.SessionReady.connect(player => {
			if (isBlacklistedUserId(player.UserId)) {
				playerStats.delete(player);
				return;
			}
			playerStats.set(player, {
				Values: EMPTY_VALUES(),
				Dirty: false,
				Loaded: false,
				Revision: 0,
				Saving: false,
				SaveFinished: new Signal<[]>(),
			});
			loadPlayer(player);
		}));
		lifecycle.add(PlayerDataService.onChanged.connect((player, action) => {
			const stats = playerStats.get(player);
			if (!stats || action.Path.size() !== 1) return;
			const key = action.Path[0];
			if (key === "Clicks" || key === "Gems" || key === "OpenedEggs" || key === "Rebirths" || key === "Playtime") {
				readValues(player, stats);
				stats.Dirty = true;
			}
		}));

		const spawn = Workspace.FindFirstChildWhichIsA("SpawnLocation", true) as SpawnLocation | undefined;
		const origin = spawn ? spawn.Position.add(new Vector3(0, 0, 24)) : new Vector3(0, 5, 0);
		boardsFolder = Workspace.FindFirstChild("GlobalLeaderboards") as Folder | undefined;
		if (!boardsFolder) {
			boardsFolder = new Instance("Folder");
			boardsFolder.Name = "GlobalLeaderboards";
			boardsFolder.Parent = Workspace;
		}
		for (let i = 0; i < BOARD_DEFINITIONS.size(); i++) {
			const definition = BOARD_DEFINITIONS[i];
			const existing: Instance | undefined = boardsFolder.FindFirstChild(definition.Key);
			let part: Part;
			if (existing && existing.IsA("Part")) part = existing;
			else part = createBoard(definition, i, origin);
			if (part.Parent !== boardsFolder) part.Parent = boardsFolder;
			// These board parts are reserved for the leaderboard display.
			// Clear stale copies from previous Studio runs before the client mounts one.
			for (const child of part.GetChildren()) {
				if (child.IsA("SurfaceGui")) child.Destroy();
			}
		}
		lifecycle.every(SAVE_INTERVAL, () => {
			for (const [player, stats] of playerStats) {
				if (stats.Loaded && stats.Dirty) task.spawn(() => savePlayer(player, stats));
			}
		});
		lifecycle.every(REFRESH_INTERVAL, () => {
			for (const definition of BOARD_DEFINITIONS) lifecycle.spawn(() => refreshBoard(definition));
		});
		for (const definition of BOARD_DEFINITIONS) lifecycle.spawn(() => refreshBoard(definition));

		if (!closeHandlerBound) {
			game.BindToClose(() => {
				const playersToSave: Array<{ Player: Player; Stats: PlayerStats }> = [];
				for (const [player, stats] of playerStats) {
					if (stats.Loaded && (stats.Dirty || stats.Saving)) playersToSave.push({ Player: player, Stats: stats });
				}

				// Save one player at a time. PlayerRemoving and periodic saves use the
				// same lock, so shutdown cannot launch duplicate writes for one UserId.
				const deadline = os.clock() + 25;
				let remaining = 0;
				for (const entry of playersToSave) {
					if (!flushPlayer(entry.Player, entry.Stats, deadline)) remaining++;
				}
				if (remaining > 0) warn(`[Leaderboards] Shutdown save timed out with ${remaining} player(s) remaining.`);
			});
			closeHandlerBound = true;
		}
	},

	PlayerRemoving(player: Player) {
		const stats = playerStats.get(player);
		if (!stats) return;

		readValues(player, stats);
		if (flushPlayer(player, stats, os.clock() + 25)) {
			playerStats.delete(player);
		} else {
			warn("[Leaderboards] Could not fully save " + player.Name + " before leaving.");
		}
	},

	Destroy() {
		// Finish durable saves before disposing the timer scope. DataStore calls
		// must not be cancelled halfway through by Connector cleanup.
		const pending: Array<{ Player: Player; Stats: PlayerStats }> = [];
		for (const [player, stats] of playerStats) pending.push({ Player: player, Stats: stats });
		for (const entry of pending) {
			if (!flushPlayer(entry.Player, entry.Stats, os.clock() + 25)) {
				warn("[Leaderboards] Could not fully save " + entry.Player.Name + " during shutdown.");
			}
		}
		lifecycle.dispose();
		lifecycle = new Connector();
		playerStats.clear();
	},
} as ServiceModule;
