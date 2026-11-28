// client/main.client.ts
import { ReplicatedStorage } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { Bootstrap } from "shared/Bootstrap";
import { PlayerDataController } from "./controllers/PlayerDataController";
import { PlayerStateController } from "./controllers/PlayerStateController";

// Controllers
PlayerDataController.init();
PlayerStateController.init();

// Bootstrap controllers
const controllersFolder = ReplicatedStorage.WaitForChild("Client")?.WaitForChild("Controllers") as Folder;
const loadTime = Bootstrap.load(controllersFolder);

// Ждём сервер
while (!Network.invokeServer("ServerReady")) {
	task.wait();
}

print(`[Client] Bootstrap complete in ${string.format("%.2f", loadTime)}ms`);

// Говорим серверу, что клиент готов
Network.fireServer("ClientReady");