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

// 3. Request data snapshot. The server itself waits for the profile to load, so one call is normally
// enough; retries only cover a dropped call (rate limit, transient error), not polling.
const SNAPSHOT_ATTEMPTS = 3;
let gotSnapshot = false;

for (let attempt = 1; attempt <= SNAPSHOT_ATTEMPTS && !gotSnapshot; attempt++) {
	gotSnapshot = Network.invokeServer("RequestDataSnapshot") === true;
	if (!gotSnapshot) {
		warn(`[Client] RequestDataSnapshot attempt ${attempt}/${SNAPSHOT_ATTEMPTS} failed`);
		task.wait(1);
	}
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
