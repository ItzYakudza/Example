// shared/network/Network.ts
import { RunService, ReplicatedStorage } from "@rbxts/services";
import { NETWORK_EVENTS, NETWORK_FUNCTIONS, NetworkEvent, NetworkFunction } from "./NetworkConfig";

const NetworkFolder = ReplicatedStorage.WaitForChild("Network") as Folder;
const EventsFolder = NetworkFolder.WaitForChild("Events") as Folder;
const FunctionsFolder = NetworkFolder.WaitForChild("Functions") as Folder;

function getRemote(name: string, className: "RemoteEvent" | "RemoteFunction") {
	const folder = className === "RemoteEvent" ? EventsFolder : FunctionsFolder;
	const remote = folder.FindFirstChild(name);
	assert(remote, `Network object "${name}" does not exist`);
	assert(remote.IsA(className), `Network object "${name}" must be a ${className}`);
	return remote;
}

export const Network = {
	initialize() {
		assert(RunService.IsServer(), "Network.initialize() is server-only");

		for (const name of NETWORK_EVENTS) {
			if (!EventsFolder.FindFirstChild(name)) {
				const remote = new Instance("RemoteEvent");
				remote.Name = name;
				remote.Parent = EventsFolder;
			}
		}

		for (const name of NETWORK_FUNCTIONS) {
			if (!FunctionsFolder.FindFirstChild(name)) {
				const remote = new Instance("RemoteFunction");
				remote.Name = name;
				remote.Parent = FunctionsFolder;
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