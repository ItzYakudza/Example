// client/main.client.ts
import { ReplicatedStorage } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { Bootstrap } from "shared/Bootstrap";
import { PlayerDataController } from "./controllers/PlayerDataController";
import { PlayerStateController } from "./controllers/PlayerStateController";
import { ClientNetworkTests } from "./tests/ClientNetworkTests";

// Controllers
PlayerDataController.init();
PlayerStateController.init();
ClientNetworkTests.init(); // тесты сети (только Studio), до ClientReady

// Bootstrap controllers
// out/client -> StarterPlayerScripts.TS, поэтому ищем папку рядом с этим скриптом
const controllersFolder = script.Parent!.WaitForChild("controllers") as Folder;
const loadTime = Bootstrap.load(controllersFolder);

// Ждём сервер
while (!Network.invokeServer("ServerReady")) {
	task.wait();
}

print(`[Client] Bootstrap complete in ${string.format("%.2f", loadTime)}ms`);

// Говорим серверу, что клиент готов
Network.fireServer("ClientReady");