import { DataStoreService, Players, RunService, UserService, Workspace } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { PlayerDataService } from "./PlayerDataService";
import { PlayerService } from "./PlayerService";
import { PlayerStateService } from "./PlayerStateService";
import { BigNum } from "shared/utils/BigNum";
import { formatCompact } from "shared/utils/FormatNumber";
import { formatTime } from "shared/utils/FormatTime";
import { Network } from "shared/network/Network";
import { LeaderboardEntry, LeaderboardSnapshot } from "shared/network/Events";

type BoardKey = "TotalClicks" | "TotalGems" | "Rebirths" | "OpenedEggs" | "Playtime";
type LeaderboardValues = Record<BoardKey, string>;

interface PlayerStats {
	Values: LeaderboardValues;
	Dirty: boolean;
	Loaded: boolean;
}

const BOARD_DEFINITIONS: Array<{ Key: BoardKey; Title: string; Color: Color3 }> = [
	{ Key: "TotalClicks", Title: "TOTAL CLICKS", Color: Color3.fromRGB(90, 190, 255) },
	{ Key: "TotalGems", Title: "TOTAL GEMS", Color: Color3.fromRGB(75, 220, 235) },
	{ Key: "Rebirths", Title: "REBIRTHS", Color: Color3.fromRGB(255, 190, 75) },
	{ Key: "OpenedEggs", Title: "OPENED EGGS", Color: Color3.fromRGB(190, 125, 255) },
	{ Key: "Playtime", Title: "PLAYTIME", Color: Color3.fromRGB(100, 225, 145) },
];
const EMPTY_VALUES = (): LeaderboardValues => ({
	TotalClicks: "0", TotalGems: "0", Rebirths: "0", OpenedEggs: "0", Playtime: "0",
});
const SAVE_INTERVAL = 60;
const REFRESH_INTERVAL = 60;
const LEADERBOARD_SIZE = 100;

const STORE_SUFFIX = RunService.IsStudio() ? "Studio" : "Production";
// One-time import of cumulative totals from the previous leaderboard storage.
const legacyExactStore = DataStoreService.GetDataStore("GlobalLeaderboardValues_" + STORE_SUFFIX + "_v1");
const orderedStores: Record<BoardKey, OrderedDataStore> = {
	TotalClicks: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_TotalClicks_" + STORE_SUFFIX + "_v2"),
	TotalGems: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_TotalGems_" + STORE_SUFFIX + "_v2"),
	Rebirths: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_Rebirths_" + STORE_SUFFIX + "_v2"),
	OpenedEggs: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_OpenedEggs_" + STORE_SUFFIX + "_v2"),
	Playtime: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_Playtime_" + STORE_SUFFIX + "_v2"),
};
const playerStats = new Map<Player, PlayerStats>();
let lifecycle = new Connector();
let boardsFolder: Folder | undefined;
let closeHandlerBound = false;
const cachedBoards: LeaderboardSnapshot = { TotalClicks: [], TotalGems: [], Rebirths: [], OpenedEggs: [], Playtime: [] };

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

function readValues(player: Player, stats: PlayerStats) {
	const data = PlayerDataService.getData(player);
	if (!data) return;
	stats.Values.TotalClicks = tostring(PlayerDataService.getTotal(player, "Clicks"));
	stats.Values.TotalGems = tostring(PlayerDataService.getTotal(player, "Gems"));
	stats.Values.OpenedEggs = tostring(data.OpenedEggs ?? 0);
	stats.Values.Rebirths = tostring(data.Rebirths);
	stats.Values.Playtime = tostring(data.Playtime);
}

function syncPlayerState(player: Player, stats: PlayerStats) {
	PlayerStateService.set(player, ["TotalClicks"], stats.Values.TotalClicks);
	PlayerStateService.set(player, ["TotalGems"], stats.Values.TotalGems);
	PlayerStateService.set(player, ["OpenedEggs"], tonumber(stats.Values.OpenedEggs) ?? 0);
}

function loadPlayer(player: Player) {
	const stats = playerStats.get(player);
	const data = PlayerDataService.getData(player);
	if (!stats || !data) return;

	if (!PlayerDataService.usingMock) {
		const [legacyOk, legacy] = pcall(() => legacyExactStore.GetAsync(keyFor(player)));
		if (legacyOk && typeIs(legacy, "table")) {
			const oldValues = legacy as { TotalClicks?: string; TotalGems?: string };
			const totals = { ...data.Totals };
			const oldClicks = tonumber(oldValues.TotalClicks);
			const oldGems = tonumber(oldValues.TotalGems);
			if (oldClicks !== undefined && oldClicks > (totals.Clicks ?? 0)) totals.Clicks = oldClicks;
			if (oldGems !== undefined && oldGems > (totals.Gems ?? 0)) totals.Gems = oldGems;
			if (totals.Clicks !== data.Totals.Clicks || totals.Gems !== data.Totals.Gems) {
				PlayerDataService.set(player, ["Totals"], totals);
			}
		}
	}

	readValues(player, stats);
	stats.Loaded = true;
	syncPlayerState(player, stats);
	stats.Dirty = true;
}

function savePlayer(player: Player) {
	const stats = playerStats.get(player);
	if (!stats || !stats.Loaded || !stats.Dirty || PlayerDataService.usingMock) return;
	readValues(player, stats);
	const snapshot: LeaderboardValues = { ...stats.Values };
	const [ok, err] = pcall(() => {
		for (const definition of BOARD_DEFINITIONS) {
			const value = tonumber(snapshot[definition.Key]) ?? 0;
			orderedStores[definition.Key].SetAsync(keyFor(player), value);
		}
	});
	if (ok) stats.Dirty = false;
	else warn("[Leaderboards] Failed to save " + player.Name + ": " + tostring(err));
}

function formatBoardValue(key: BoardKey, raw: number): string {
	if (key === "Playtime") return formatTime(math.max(0, raw), { style: "units", trimLeadingZeros: true });
	return formatCompact(BigNum.from(tostring(raw)));
}

function refreshBoard(definition: (typeof BOARD_DEFINITIONS)[number]) {
	if (PlayerDataService.usingMock) return;
	const [ok, pages] = pcall(() => orderedStores[definition.Key].GetSortedAsync(false, LEADERBOARD_SIZE));
	if (!ok || !pages) return;
	const entries: LeaderboardEntry[] = [];
	for (const item of pages.GetCurrentPage()) {
		const userId = tonumber(item.key);
		if (!userId) continue;
		let username = "Player " + item.key;
		const online = Players.GetPlayerByUserId(userId);
		if (online) username = online.Name;
		else {
			const [userOk, users] = pcall(() => UserService.GetUserInfosByUserIdsAsync([userId]));
			if (userOk && users[0]) username = users[0].Username;
		}
		entries.push({ Name: username, Value: formatBoardValue(definition.Key, item.value) });
	}
	cachedBoards[definition.Key] = entries;
	Network.fireAllClients("LeaderboardsUpdate", definition.Key, entries);
}

export const LeaderboardsService = {
	Id: "LeaderboardsService",
	DependsOn: ["PlayerDataService", "PlayerService", "PlayerStateService"],

	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		Network.onServerInvoke("GetLeaderboards", () => cachedBoards);
		lifecycle.add(PlayerService.SessionReady.connect(player => {
			playerStats.set(player, { Values: EMPTY_VALUES(), Dirty: false, Loaded: false });
			loadPlayer(player);
		}));
		lifecycle.add(PlayerDataService.onChanged.connect((player, action) => {
			const stats = playerStats.get(player);
			if (!stats || action.Path.size() !== 1) return;
			const key = action.Path[0];
			if (key === "Clicks" || key === "Gems" || key === "OpenedEggs" || key === "Rebirths" || key === "Playtime") {
				readValues(player, stats);
				stats.Dirty = true;
				syncPlayerState(player, stats);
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
			for (const child of part.GetChildren()) {
				if (child.IsA("SurfaceGui") && child.Name === "LeaderboardSurface") child.Destroy();
			}
		}
		lifecycle.every(SAVE_INTERVAL, () => {
			for (const [player, stats] of playerStats) {
				if (stats.Loaded) lifecycle.spawn(() => savePlayer(player));
			}
		});
		lifecycle.every(REFRESH_INTERVAL, () => {
			for (const definition of BOARD_DEFINITIONS) lifecycle.spawn(() => refreshBoard(definition));
		});
		for (const definition of BOARD_DEFINITIONS) lifecycle.spawn(() => refreshBoard(definition));

		if (!closeHandlerBound) {
			game.BindToClose(() => {
				const playersToSave: Player[] = [];
				for (const [player, stats] of playerStats) if (stats.Loaded && stats.Dirty) playersToSave.push(player);
				let remaining = playersToSave.size();
				for (const player of playersToSave) {
					task.spawn(() => {
						savePlayer(player);
						remaining--;
					});
				}
				const deadline = os.clock() + 25;
				while (remaining > 0 && os.clock() < deadline) task.wait(0.1);
				if (remaining > 0) warn(`[Leaderboards] Shutdown save timed out with ${remaining} player(s) remaining.`);
			});
			closeHandlerBound = true;
		}
	},

	PlayerRemoving(player: Player) {
		const stats = playerStats.get(player);
		if (stats) {
			readValues(player, stats);
			stats.Dirty = true;
			savePlayer(player);
			playerStats.delete(player);
		}
	},

	Destroy() {
		lifecycle.dispose();
		lifecycle = new Connector();
		for (const [player] of playerStats) savePlayer(player);
		playerStats.clear();
	},
} as ServiceModule;
