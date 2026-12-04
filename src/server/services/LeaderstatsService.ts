// server/services/LeaderstatsService.ts
import { Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "./PlayerDataService";
import { PlayerService } from "./PlayerService";

interface LeaderstatValues {
	Clicks: NumberValue;
	Rebirths: NumberValue;
	Gems: NumberValue;
}

const stats = new Map<Player, LeaderstatValues>();

function createLeaderstats(player: Player): LeaderstatValues {
	const folder = new Instance("Folder");
	folder.Name = "leaderstats";
	folder.Parent = player;

	const clicks = new Instance("NumberValue");
	clicks.Name = "Clicks";
	clicks.Value = 0;
	clicks.Parent = folder;

	const rebirths = new Instance("NumberValue");
	rebirths.Name = "Rebirths";
	rebirths.Value = 0;
	rebirths.Parent = folder;

	const gems = new Instance("NumberValue");
	gems.Name = "Gems";
	gems.Value = 0;
	gems.Parent = folder;

	const values: LeaderstatValues = { Clicks: clicks, Rebirths: rebirths, Gems: gems };
	stats.set(player, values);
	return values;
}

function syncLeaderstats(player: Player) {
	const data = PlayerDataService.getData(player);
	const values = stats.get(player);
	if (!data || !values) return;

	values.Clicks.Value = data.Clicks;
	values.Rebirths.Value = data.Rebirths;
	values.Gems.Value = data.Gems;
}

export const LeaderstatsService: ServiceModule = {
	Id: "LeaderstatsService",
	DependsOn: ["PlayerDataService", "PlayerService"],

	Init() {
		PlayerService.SessionReady.connect((player: Player) => {
			if (!stats.has(player)) {
				createLeaderstats(player);
			}
			syncLeaderstats(player);
		});
	},

	Start() {
		// Синк раз в 0.25 сек — для кликера нормально, без circular import
		task.spawn(() => {
			while (true) {
				task.wait(0.25);
				for (const player of Players.GetPlayers()) {
					if (stats.has(player)) {
						syncLeaderstats(player);
					} else if (PlayerDataService.getData(player)) {
						createLeaderstats(player);
						syncLeaderstats(player);
					}
				}
			}
		});
	},

	PlayerRemoving(player: Player) {
		stats.delete(player);
	},
};