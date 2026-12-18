// server/services/LeaderstatsService.ts
import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { PlayerDataService } from "./PlayerDataService";
import { PlayerService } from "./PlayerService";
import { DataSet } from "shared/network/Actions";
import { formatCompact } from "shared/utils/FormatNumber";
import { PLAYER_LEADERSTAT_KEYS } from "shared/config/PlayerStats";

const STAT_KEYS = PLAYER_LEADERSTAT_KEYS;

type StatKey = (typeof STAT_KEYS)[number];
type LeaderstatValues = Record<StatKey, StringValue>;

const stats = new Map<Player, LeaderstatValues>();
let lifecycle = new Connector();

function createLeaderstats(player: Player): LeaderstatValues {
	const folder = new Instance("Folder");
	folder.Name = "leaderstats";
	folder.Parent = player;

	const values = {} as LeaderstatValues;

	STAT_KEYS.forEach((key, index) => {
		const stat = new Instance("StringValue");
		stat.Name = key;
		stat.Value = "0";
		stat.Parent = folder;

		const priority = new Instance("IntValue");
		priority.Name = "Priority";
		priority.Value = STAT_KEYS.size() - index;
		priority.Parent = stat;

		values[key] = stat;
	});

	stats.set(player, values);
	return values;
}

function updateStat(player: Player, key: StatKey) {
	const data = PlayerDataService.getData(player);
	const values = stats.get(player);
	if (!data || !values) return;

	values[key].Value = formatCompact(data[key]);
}

function syncAllLeaderstats(player: Player) {
	for (const key of STAT_KEYS) {
		updateStat(player, key);
	}
}

function isStatKey(key: string | number | undefined): key is StatKey {
	return typeIs(key, "string") && STAT_KEYS.includes(key as StatKey);
}

export const LeaderstatsService: ServiceModule = {
	Id: "LeaderstatsService",
	DependsOn: ["PlayerDataService", "PlayerService"],

	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		lifecycle.add(PlayerService.SessionReady.connect((player: Player) => {
			if (!stats.has(player)) createLeaderstats(player);
			syncAllLeaderstats(player);
		}));

		lifecycle.add(PlayerDataService.onChanged.connect((player: Player, action: DataSet) => {
			const key = action.Path[0];
			if (isStatKey(key)) {
				updateStat(player, key);
			}
		}));
	},

	Destroy() {
		lifecycle.dispose();
		lifecycle = new Connector();
		for (const [, values] of stats) values.Shards.Parent?.Destroy();
		stats.clear();
	},

	PlayerRemoving(player: Player) {
		const values = stats.get(player);
		values?.Shards.Parent?.Destroy();
		stats.delete(player);
	},
};
