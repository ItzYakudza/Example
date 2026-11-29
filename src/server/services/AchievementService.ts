// server/services/AchievementService.ts
import { Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { ACHIEVEMENTS, readStat } from "shared/config/Achievements";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerService } from "server/services/PlayerService";

const CHECK_INTERVAL = 1;

/**
 * Раз в секунду для каждого игрока: досылает клиенту счётчик нажатий (ClickCount меняется без отправки,
 * чтобы не удваивать трафик каждого клика) и выдаёт ачивки, чьи цели достигнуты.
 */
function runLoop(player: Player) {
	let lastSentClickCount = -1;

	while (player.IsDescendantOf(Players)) {
		task.wait(CHECK_INTERVAL);

		const data = PlayerDataService.getData(player);
		if (!data) continue;

		if (data.ClickCount !== lastSentClickCount) {
			lastSentClickCount = data.ClickCount;
			PlayerDataService.set(player, ["ClickCount"], data.ClickCount);
		}

		for (const def of ACHIEVEMENTS) {
			if (data.Achievements[def.Id] === true) continue;
			if (readStat(data, def.Stat) < def.Target) continue;

			PlayerDataService.set(player, ["Achievements", def.Id], true);
			PlayerDataService.increment(player, ["Gems"], def.Gems);
		}
	}
}

export const AchievementService: ServiceModule = {
	Id: "AchievementService",
	DependsOn: ["PlayerService"],

	Init() {
		PlayerService.SessionReady.connect((player) => runLoop(player));
	},
};
