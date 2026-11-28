// client/main.client.ts
import { Network } from "shared/network/Network";
import { Bootstrap } from "shared/Bootstrap";
import { mountApp } from "client/ui/App";

// 1. Bootstrap controllers
const controllersFolder = script.Parent!.WaitForChild("controllers") as Folder;
const loadTime = Bootstrap.load(controllersFolder);

print(`[Client] Bootstrap complete in ${string.format("%.2f", loadTime)}ms`);

// 3. Request data snapshot (retry until server session is ready)
const SNAPSHOT_TIMEOUT = 30;
const start = os.clock();
let gotSnapshot = false;

while (os.clock() - start < SNAPSHOT_TIMEOUT) {
	const ok = Network.invokeServer("RequestDataSnapshot") as boolean;
	if (ok) {
		gotSnapshot = true;
		break;
	}
	task.wait(0.1);
}

if (!gotSnapshot) {
	warn("[Client] RequestDataSnapshot failed — server session not ready in time");
} else {
	print("[Client] Data snapshot requested successfully");
}

// 4. Mount UI layer (Vide)
const destroyUi = mountApp();
print("[Client] UI layer mounted (Vide)");

export { destroyUi };
