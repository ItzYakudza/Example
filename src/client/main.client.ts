// client/main.client.ts
import { Network } from "shared/network/Network";
import { Bootstrap } from "shared/Bootstrap";
import { ClientNetworkTests } from "./tests/ClientNetworkTests";

// 1. Bootstrap controllers (подписки на DataUpdate/StateUpdate в Init)
// out/client -> StarterPlayerScripts.TS
const controllersFolder = script.Parent!.WaitForChild("controllers") as Folder;
const loadTime = Bootstrap.load(controllersFolder);

print(`[Client] Bootstrap complete in ${string.format("%.2f", loadTime)}ms`);

// 2. Studio network tests — слушаем TestPing до запроса снимка
ClientNetworkTests.init();

// 3. Запрашиваем снимок данных (ретраи, пока сессия на сервере не готова)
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
