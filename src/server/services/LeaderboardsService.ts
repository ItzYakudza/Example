import { DataStoreService, Players, RunService, UserService, Workspace } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { PlayerDataService } from "./PlayerDataService";
import { PlayerService } from "./PlayerService";
import { PlayerStateService } from "./PlayerStateService";
import { BigNum } from "shared/utils/BigNum";
import { formatCompact } from "shared/utils/FormatNumber";
import { formatTime } from "shared/utils/FormatTime";
import { DataSet } from "shared/network/Actions";
import { Network } from "shared/network/Network";
import { LeaderboardEntry, LeaderboardSnapshot } from "shared/network/Events";

type BoardKey = "TotalClicks" | "TotalGems" | "Rebirths" | "OpenedEggs" | "Playtime";
type LeaderboardValues = Record<BoardKey, string>;

interface PlayerStats {
	Values: LeaderboardValues;
	Dirty: boolean;
	Loaded: boolean;
	PendingClicks: string;
	PendingGems: string;
	PendingEggs: number;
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
const exactStore = DataStoreService.GetDataStore("GlobalLeaderboardValues_" + STORE_SUFFIX + "_v1");
const orderedStores: Record<BoardKey, OrderedDataStore> = {
	TotalClicks: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_TotalClicks_" + STORE_SUFFIX + "_v1"),
	TotalGems: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_TotalGems_" + STORE_SUFFIX + "_v1"),
	Rebirths: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_Rebirths_" + STORE_SUFFIX + "_v1"),
	OpenedEggs: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_OpenedEggs_" + STORE_SUFFIX + "_v1"),
	Playtime: DataStoreService.GetOrderedDataStore("GlobalLeaderboard_Playtime_" + STORE_SUFFIX + "_v1"),
};
const playerStats = new Map<Player, PlayerStats>();
let lifecycle = new Connector();
let boardsFolder: Folder | undefined;
let closeHandlerBound = false;
const cachedBoards: LeaderboardSnapshot = { TotalClicks: [], TotalGems: [], Rebirths: [], OpenedEggs: [], Playtime: [] };

function keyFor(player: Player): string {
	return tostring(player.UserId);
}

function logScore(value: string): number {
	const number = BigNum.from(value);
	if (!number.isFinite() || number.isNegative() || number.isZero()) return 0;
	const logarithm = number.exponent + math.log10(number.mantissa);
	return math.floor(logarithm * 1_000_000 + 0.5);
}

function addValue(current: string, amount: number): string {
	if (amount <= 0 || amount !== amount || amount === math.huge) return current;
	return BigNum.from(current).add(amount).toString();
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

function formatBoardValue(key: BoardKey, raw: string): string {
	if (key === "Playtime") return formatTime(math.max(0, tonumber(raw) ?? 0), { style: "units", trimLeadingZeros: true });
	return formatCompact(BigNum.from(raw));
}
function loadPlayer(player: Player) {
	const stats = playerStats.get(player);
	if (!stats) return;
	if (PlayerDataService.usingMock) {
		stats.Loaded = true;
		syncPlayerState(player, stats);
		return;
	}
	const [ok, value] = pcall(() => exactStore.GetAsync(keyFor(player)));
	if (!ok) {
		warn("[Leaderboards] Failed to load " + player.Name + ": " + tostring(value));
		return;
	}
	if (typeIs(value, "table")) {
		const saved = value as LeaderboardValues;
		for (const definition of BOARD_DEFINITIONS) {
			const raw = saved[definition.Key];
			if (typeIs(raw, "string")) stats.Values[definition.Key] = raw;
		}
	}
	const data = PlayerDataService.getData(player);
	if (data) {
		stats.Values.Rebirths = tostring(data.Rebirths);
		stats.Values.Playtime = tostring(data.Playtime);
	}
	const hadPendingChanges = stats.PendingClicks !== "0" || stats.PendingGems !== "0" || stats.PendingEggs > 0;
	stats.Values.TotalClicks = addValue(stats.Values.TotalClicks, tonumber(stats.PendingClicks) ?? 0);
	stats.Values.TotalGems = addValue(stats.Values.TotalGems, tonumber(stats.PendingGems) ?? 0);
	stats.Values.OpenedEggs = tostring((tonumber(stats.Values.OpenedEggs) ?? 0) + stats.PendingEggs);
	stats.PendingClicks = "0";
	stats.PendingGems = "0";
	stats.PendingEggs = 0;
	stats.Loaded = true;
	stats.Dirty = hadPendingChanges;
	syncPlayerState(player, stats);
}

function syncPlayerState(player: Player, stats: PlayerStats) {
	PlayerStateService.set(player, ["TotalClicks"], stats.Values.TotalClicks);
	PlayerStateService.set(player, ["TotalGems"], stats.Values.TotalGems);
	PlayerStateService.set(player, ["OpenedEggs"], tonumber(stats.Values.OpenedEggs) ?? 0);
}

function savePlayer(player: Player) {
	const stats = playerStats.get(player);
	if (!stats || !stats.Loaded || !stats.Dirty || PlayerDataService.usingMock) return;
	const data = PlayerDataService.getData(player);
	if (data) {
		stats.Values.Rebirths = tostring(data.Rebirths);
		stats.Values.Playtime = tostring(data.Playtime);
	}
	const snapshot: LeaderboardValues = {
		TotalClicks: stats.Values.TotalClicks,
		TotalGems: stats.Values.TotalGems,
		Rebirths: stats.Values.Rebirths,
		OpenedEggs: stats.Values.OpenedEggs,
		Playtime: stats.Values.Playtime,
	};
	const [ok, err] = pcall(() => {
		exactStore.SetAsync(keyFor(player), snapshot);
		for (const definition of BOARD_DEFINITIONS) {
			orderedStores[definition.Key].SetAsync(keyFor(player), logScore(snapshot[definition.Key]));
		}
	});
	if (ok) stats.Dirty = false;
	else warn("[Leaderboards] Failed to save " + player.Name + ": " + tostring(err));
}

function refreshBoard(definition: (typeof BOARD_DEFINITIONS)[number]) {
	if (PlayerDataService.usingMock) return;
	const [ok, pages] = pcall(() => orderedStores[definition.Key].GetSortedAsync(false, LEADERBOARD_SIZE));
	if (!ok || !pages) return;
	const entries: LeaderboardEntry[] = [];
	for (const item of pages.GetCurrentPage()) {
		const userId = tonumber(item.key);
		if (!userId) continue;
		const [readOk, raw] = pcall(() => exactStore.GetAsync(item.key));
		if (!readOk || !typeIs(raw, "table")) continue;
		const exact = (raw as LeaderboardValues)[definition.Key];
		if (!typeIs(exact, "string")) continue;
		let username = "Player " + item.key;
		const online = Players.GetPlayerByUserId(userId);
		if (online) username = online.Name;
		else {
			const [userOk, users] = pcall(() => UserService.GetUserInfosByUserIdsAsync([userId]));
			if (userOk && users[0]) username = users[0].Username;
		}
		entries.push({ Name: username, Value: formatBoardValue(definition.Key, exact) });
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
			playerStats.set(player, {
				Values: EMPTY_VALUES(),
				Dirty: false,
				Loaded: false,
				PendingClicks: "0",
				PendingGems: "0",
				PendingEggs: 0,
			});
			lifecycle.spawn(() => loadPlayer(player));
		}));
		lifecycle.add(PlayerDataService.onChanged.connect((player, action: DataSet) => {
			const stats = playerStats.get(player);
			if (!stats || action.Path.size() !== 1) return;
			const key = action.Path[0];
			if (key === "Clicks" && action.Delta !== undefined && action.Delta > 0) {
				if (stats.Loaded) {
					stats.Values.TotalClicks = addValue(stats.Values.TotalClicks, action.Delta);
					syncPlayerState(player, stats);
				} else stats.PendingClicks = addValue(stats.PendingClicks, action.Delta);
				stats.Dirty = true;
			} else if (key === "Gems" && action.Delta !== undefined && action.Delta > 0) {
				if (stats.Loaded) {
					stats.Values.TotalGems = addValue(stats.Values.TotalGems, action.Delta);
					syncPlayerState(player, stats);
				} else stats.PendingGems = addValue(stats.PendingGems, action.Delta);
				stats.Dirty = true;
			} else if (key === "Rebirths" || key === "Playtime") {
				const data = PlayerDataService.getData(player);
				if (data) {
					if (key === "Rebirths") stats.Values.Rebirths = tostring(data.Rebirths);
					else stats.Values.Playtime = tostring(data.Playtime);
				}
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
			for (const child of part.GetChildren()) {
				if (child.IsA("SurfaceGui") && child.Name === "LeaderboardSurface") child.Destroy();
			}
		}
		lifecycle.every(SAVE_INTERVAL, () => {
			for (const [player, stats] of playerStats) {
			if (stats.Loaded) lifecycle.spawn(() => savePlayer(player));
			else lifecycle.spawn(() => loadPlayer(player));
		}
		});
		lifecycle.every(REFRESH_INTERVAL, () => {
			for (const definition of BOARD_DEFINITIONS) {
				lifecycle.spawn(() => refreshBoard(definition));
			}
		});
		for (const definition of BOARD_DEFINITIONS) {
			lifecycle.spawn(() => refreshBoard(definition));
		}

		if (!closeHandlerBound) {
			game.BindToClose(() => {
				const playersToSave: Player[] = [];
				for (const [player, stats] of playerStats) {
					if (stats.Loaded && stats.Dirty) playersToSave.push(player);
				}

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

	recordEggs(player: Player, count: number) {
		const stats = playerStats.get(player);
		if (!stats || count <= 0) return;
		if (stats.Loaded) {
			stats.Values.OpenedEggs = tostring((tonumber(stats.Values.OpenedEggs) ?? 0) + count);
			syncPlayerState(player, stats);
		} else stats.PendingEggs += count;
		stats.Dirty = true;
	},

	PlayerRemoving(player: Player) {
		const stats = playerStats.get(player);
		if (stats) {
			const data = PlayerDataService.getData(player);
			if (data) {
				stats.Values.Rebirths = tostring(data.Rebirths);
				stats.Values.Playtime = tostring(data.Playtime);
			}
			// Best-effort final write; profile removal runs after this module due reverse dependency order.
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
} as ServiceModule & { recordEggs(player: Player, count: number): void };
