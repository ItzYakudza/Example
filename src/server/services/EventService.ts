// server/services/EventService.ts
import { RunService } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { GOLDEN_HOUR } from "shared/config/Economy";
import { GlobalEvent } from "server/state/GlobalEvent";
import { PlayerService } from "server/services/PlayerService";

// В Studio события идут чаще, чтобы их было удобно проверять
const FIRST_DELAY = RunService.IsStudio() ? 20 : 120;
const MIN_INTERVAL = RunService.IsStudio() ? 40 : 360;
const MAX_INTERVAL = RunService.IsStudio() ? 70 : 600;

/** Периодически включает Golden Hour: все клики у всех игроков сервера умножаются. */
export const EventService: ServiceModule = {
	Id: "EventService",
	DependsOn: ["PlayerService"],

	Init() {
		// Кто зашёл посреди события, тоже его видит
		PlayerService.SessionReady.connect((player) => {
			const info = GlobalEvent.getInfo();
			if (info) Network.fireClient("GlobalEvent", player, info.Name, info.SecondsLeft, info.Multiplier);
		});
	},

	// Start идёт в своём потоке (Bootstrap), поэтому бесконечный цикл с ожиданием здесь допустим
	Start() {
		task.wait(FIRST_DELAY);

		while (true) {
			GlobalEvent.start(GOLDEN_HOUR.Name, GOLDEN_HOUR.Multiplier, GOLDEN_HOUR.Duration);
			Network.fireAllClients("GlobalEvent", GOLDEN_HOUR.Name, GOLDEN_HOUR.Duration, GOLDEN_HOUR.Multiplier);

			task.wait(GOLDEN_HOUR.Duration);

			GlobalEvent.stop();
			Network.fireAllClients("GlobalEvent", "", 0, 1);

			task.wait(math.random(MIN_INTERVAL, MAX_INTERVAL));
		}
	},
};
