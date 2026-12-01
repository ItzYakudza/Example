// server/main.server.ts
import { Network } from "shared/network/Network";
import { Bootstrap } from "shared/Bootstrap";

// Метка сборки: если в Output её нет или она старая, Studio запустил не свежий код сервера
print("[Server] build 2026-12-01 economy-v2 (Rebirth check: slots + clicks)");

// 1. Network remotes
Network.initialize();

// 2. Bootstrap services (Init → Start → PlayerAdded для уже сидящих)
// out/server -> ServerScriptService.TS
const servicesFolder = script.Parent!.WaitForChild("services") as Folder;
const loadTime = Bootstrap.load(servicesFolder);

print(`[Server] Bootstrap complete in ${string.format("%.2f", loadTime)}ms`);
