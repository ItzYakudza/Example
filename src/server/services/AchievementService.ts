// server/services/AchievementService.ts
import { Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { ACHIEVEMENTS, readStat } from "shared/config/Achievements";
import { PlayerDataService } from "server/services/PlayerDataService";
import { PlayerService } from "server/services/PlayerService";

/** Как часто фоновый цикл проверяет время игры и досылает счётчик нажатий. */
const TICK = 0.25;

/**
 * Ачивки. check() вызывается сразу после действий (клик, реберт, покупка, код), поэтому награда приходит
 * в тот же момент, когда цель достигнута. Фоновый цикл нужен только для времени игры
 * и для синхронизации ClickCount (он меняется без отправки, чтобы не удваивать трафик каждого клика).
 */
export const AchievementService: ServiceModule & {
	/** Выдаёт все ачивки, цели которых уже достигнуты. */
	check(player: Player): void;
} = {
	Id: "AchievementService",
	DependsOn: ["PlayerService"],

	Init() {
		PlayerService.SessionReady.connect((player) => {
			let lastSentClickCount = -1;

			while (player.IsDescendantOf(Players)) {
				task.wait(TICK);

				const data = PlayerDataService.getData(player);
				if (!data) continue;

				if (data.ClickCount !== lastSentClickCount) {
					lastSentClickCount = data.ClickCount;
					PlayerDataService.set(player, ["ClickCount"], data.ClickCount);
				}

				this.check(player);
			}
		});
	},

	check(player: Player) {
		const data = PlayerDataService.getData(player);
		if (!data) return;

		for (const def of ACHIEVEMENTS) {
			if (data.Achievements[def.Id] === true) continue;
			if (readStat(data, def.Stat) < def.Target) continue;

			PlayerDataService.set(player, ["Achievements", def.Id], true);
			PlayerDataService.increment(player, ["Gems"], def.Gems);
		}
	},
};
