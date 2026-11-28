// server/main.server.ts
import { ReplicatedStorage, ServerScriptService } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { Bootstrap } from "shared/Bootstrap";
import { PlayerDataService } from "./services/PlayerDataService";
import { PlayerService } from "./services/PlayerService";
import { ServerNetworkTests } from "./tests/ServerNetworkTests";

// 1. Network
Network.initialize();

// 2. ServerReady
let serverReady = false;
Network.onServerInvoke("ServerReady", () => serverReady);

// 3. Services init
PlayerDataService.init();
PlayerService.start();
ServerNetworkTests.start(); // тесты сети (только Studio)

// 4. Bootstrap services
// out/server -> ServerScriptService.TS, поэтому ищем папку рядом с этим скриптом
const servicesFolder = script.Parent!.WaitForChild("services") as Folder;
const loadTime = Bootstrap.load(servicesFolder);

serverReady = true;
print(`[Server] Bootstrap complete in ${string.format("%.2f", loadTime)}ms`);

task.spawn(() => {
	let counter = 0;

	while (true) {
		counter += 1;

		for (const player of game.GetService("Players").GetPlayers()) {
			PlayerDataService.increment(player, ["Playtime"], 1);
			PlayerDataService.increment(player, ["Tokens"], 5); // +5 токенов каждую секунду

			const data = PlayerDataService.getData(player);
			if (data) {
				print(`[Test] #${counter} | ${player.Name} | Playtime: ${data.Playtime} | Tokens: ${data.Tokens}`);
			}
		}

		task.wait(1);
	}
});