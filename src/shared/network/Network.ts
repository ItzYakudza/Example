// shared/network/Network.ts
import { RunService, ReplicatedStorage } from "@rbxts/services";
import { NETWORK_EVENTS, NETWORK_FUNCTIONS, NetworkEvent, NetworkFunction } from "./NetworkConfig";

function ensureFolder(parent: Instance, name: string): Folder {
	let folder = parent.FindFirstChild(name) as Folder | undefined;
	if (!folder) {
		if (RunService.IsClient()) {
			folder = parent.WaitForChild(name) as Folder;
		} else {
			folder = new Instance("Folder");
			folder.Name = name;
			folder.Parent = parent;
		}
	}
	return folder;
}

function getNetworkFolders() {
	const networkFolder = ensureFolder(ReplicatedStorage, "Network");
	const eventsFolder = ensureFolder(networkFolder, "Events");
	const functionsFolder = ensureFolder(networkFolder, "Functions");
	return { eventsFolder, functionsFolder };
}

function getRemote(name: string, className: "RemoteEvent" | "RemoteFunction") {
	const { eventsFolder, functionsFolder } = getNetworkFolders();
	const folder = className === "RemoteEvent" ? eventsFolder : functionsFolder;

	let remote = folder.FindFirstChild(name);
	if (!remote && RunService.IsClient()) {
		remote = folder.WaitForChild(name, 10);
	}

	assert(remote, `Network object "${name}" does not exist`);
	assert(remote.IsA(className), `Network object "${name}" must be a ${className}`);
	return remote;
}

export const Network = {
	initialize() {
		assert(RunService.IsServer(), "Network.initialize() is server-only");

		const { eventsFolder, functionsFolder } = getNetworkFolders();

		for (const name of NETWORK_EVENTS) {
			if (!eventsFolder.FindFirstChild(name)) {
				const remote = new Instance("RemoteEvent");
				remote.Name = name;
				remote.Parent = eventsFolder;
			}
		}

		for (const name of NETWORK_FUNCTIONS) {
			if (!functionsFolder.FindFirstChild(name)) {
				const remote = new Instance("RemoteFunction");
				remote.Name = name;
				remote.Parent = functionsFolder;
			}
		}

		print("[Network] Initialized");
	},

	onClient(name: NetworkEvent, callback: (...args: unknown[]) => void) {
		const event = getRemote(name, "RemoteEvent") as RemoteEvent;
		return event.OnClientEvent.Connect(callback);
	},

	fireServer(name: NetworkEvent, ...args: unknown[]) {
		const event = getRemote(name, "RemoteEvent") as RemoteEvent;
		event.FireServer(...args);
	},

	onServer(name: NetworkEvent, callback: (player: Player, ...args: unknown[]) => void) {
		const event = getRemote(name, "RemoteEvent") as RemoteEvent;
		return event.OnServerEvent.Connect(callback);
	},

	fireClient(name: NetworkEvent, player: Player, ...args: unknown[]) {
		const event = getRemote(name, "RemoteEvent") as RemoteEvent;
		event.FireClient(player, ...args);
	},

	fireAllClients(name: NetworkEvent, ...args: unknown[]) {
		const event = getRemote(name, "RemoteEvent") as RemoteEvent;
		event.FireAllClients(...args);
	},

	onServerInvoke(name: NetworkFunction, callback: (player: Player, ...args: unknown[]) => unknown) {
		const fn = getRemote(name, "RemoteFunction") as RemoteFunction;
		fn.OnServerInvoke = callback;
	},

	invokeServer(name: NetworkFunction, ...args: unknown[]): unknown {
		const fn = getRemote(name, "RemoteFunction") as RemoteFunction;
		return fn.InvokeServer(...args);
	},
};
