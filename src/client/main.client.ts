// client/main.client.ts
import { Players } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { Bootstrap } from "shared/Bootstrap";
import { mountApp } from "client/ui/App";

// Remove Roblox's default character sound controller from PlayerScripts, including respawns.
const playerScripts = Players.LocalPlayer.WaitForChild("PlayerScripts");
const removeDefaultCharacterSounds = (child: Instance) => {
	if (child.Name === "RbxCharacterSounds" && (child.IsA("LocalScript") || child.IsA("Script"))) {
		child.Destroy();
	}
};
playerScripts.ChildAdded.Connect(removeDefaultCharacterSounds);
for (const child of playerScripts.GetChildren()) removeDefaultCharacterSounds(child);

// 1. Bootstrap controllers
const controllersFolder = script.Parent!.WaitForChild("controllers") as Folder;
const loadTime = Bootstrap.load(controllersFolder);

// Mount immediately after controller listeners are registered. Snapshot loading can yield,
// but it must not block the first UI frame.
const destroyUi = mountApp();
print("[Client] UI layer mounted (Vide)");

// Load the authoritative snapshot independently from UI startup.
const SNAPSHOT_ATTEMPTS = 3;
task.spawn(() => {
	for (let attempt = 1; attempt <= SNAPSHOT_ATTEMPTS; attempt++) {
		const [ok, received] = pcall(() => Network.invokeServer("RequestDataSnapshot"));
		if (ok && received === true) {
			print("[Client] Data snapshot requested successfully");
			return;
		}
		warn(`[Client] RequestDataSnapshot attempt ${attempt}/${SNAPSHOT_ATTEMPTS} failed`);
		if (attempt < SNAPSHOT_ATTEMPTS) task.wait(1);
	}
	warn("[Client] RequestDataSnapshot failed — server session not ready in time");
});

export { destroyUi };
