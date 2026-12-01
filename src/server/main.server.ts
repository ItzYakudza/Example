// server/main.server.ts
import { Network } from "shared/network/Network";
import { Bootstrap } from "shared/Bootstrap";

// 1. Network remotes
Network.initialize();
print("yyyyyy t est");

// 2. Bootstrap services (Init → Start → PlayerAdded для уже сидящих)
// out/server -> ServerScriptService.TS
const servicesFolder = script.Parent!.WaitForChild("services") as Folder;
const loadTime = Bootstrap.load(servicesFolder);

print(`[Server] Bootstrap complete in ${string.format("%.2f", loadTime)}ms`);
