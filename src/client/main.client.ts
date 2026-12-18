// client/main.client.ts
import { Players } from "@rbxts/services";
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import { Bootstrap } from "shared/Bootstrap";
import { mountApp } from "client/ui/App";
import { startLoadingScreen } from "client/LoadingScreen";

const lifecycle = new Connector();

// Remove Roblox's default character sound controller from PlayerScripts, including respawns.
const playerScripts = Players.LocalPlayer.WaitForChild("PlayerScripts");
const removeDefaultCharacterSounds = (child: Instance) => {
	if (child.Name === "RbxCharacterSounds" && (child.IsA("LocalScript") || child.IsA("Script"))) {
		child.Destroy();
	}
};
lifecycle.connect(playerScripts.ChildAdded, removeDefaultCharacterSounds);
for (const child of playerScripts.GetChildren()) removeDefaultCharacterSounds(child);

// Bootstrap controllers and mount the UI once their listeners are registered.
const controllersFolder = script.Parent!.WaitForChild("controllers") as Folder;
const loadTime = Bootstrap.load(controllersFolder);

// Load the authoritative snapshot independently from UI startup.
const SNAPSHOT_ATTEMPTS = 3;
lifecycle.spawn(() => {
	for (let attempt = 1; attempt <= SNAPSHOT_ATTEMPTS; attempt++) {
		if (!lifecycle.isConnected()) return;
		const [ok, received] = pcall(() => Network.invokeServer("RequestDataSnapshot"));
		if (ok && received === true) {
			print("[Client] Data snapshot requested successfully");
			return;
		}
		warn(`[Client] RequestDataSnapshot attempt ${attempt}/${SNAPSHOT_ATTEMPTS} failed`);
		if (attempt < SNAPSHOT_ATTEMPTS) task.wait(0.25 * attempt);
	}
	warn("[Client] RequestDataSnapshot failed — server session not ready in time");
});

let destroyUi: (() => void) | undefined;
const stopLoadingScreen = startLoadingScreen(() => {
	if (!lifecycle.isConnected()) return;
	destroyUi = mountApp();
	lifecycle.add(destroyUi);
	print("[Client] UI layer mounted (Vide)");
});
lifecycle.add(stopLoadingScreen);

lifecycle.once(script.Destroying, () => {
	lifecycle.dispose();
	Bootstrap.stop();
	Network.shutdown();
});

export { destroyUi };
