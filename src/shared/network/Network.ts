// shared/network/Network.ts
import { RunService, ReplicatedStorage } from "@rbxts/services";
import { NETWORK_EVENTS, NETWORK_FUNCTIONS, NetworkEvent, NetworkFunction } from "./NetworkConfig";

type RemoteClass = "RemoteEvent" | "RemoteFunction";

// Соль для имён. Файл лежит в shared, поэтому на сервере и клиенте она одинаковая.
// Поменяешь соль - поменяются все реальные имена в игре.
const SALT = "change-me";

// Логическое имя ("DataUpdate") -> реальное имя инстанса (16 hex-символов).
// Хеш детерминированный, поэтому клиенту не нужно ничего получать с сервера.
function obfuscate(name: string): string {
	const str = `${SALT}:${name}`;
	let h1 = 5381;
	let h2 = 52711;
	for (const i of $range(1, str.size())) {
		const [code] = str.byte(i);
		h1 = (h1 * 33 + code) % 4294967296;
		h2 = (h2 * 131 + code) % 4294967296;
	}
	return string.format("%08x%08x", h1, h2);
}

function physicalName(className: RemoteClass, name: string) {
	return obfuscate(`${className}:${name}`);
}

const rootName = obfuscate("__root");
const remotes = new Map<string, Instance>();
let root: Folder | undefined;

// Сервер: создаёт папку и все ремоуты (один раз). Клиент: ждёт папку.
// Вызывается лениво из getRemote, поэтому порядок загрузки модулей не важен.
function ensureRoot(): Folder {
	if (root) return root;

	if (RunService.IsServer()) {
		const folder = new Instance("Folder");
		folder.Name = rootName;

		const used = new Set<string>();
		const add = (className: RemoteClass, name: string) => {
			const physical = physicalName(className, name);
			assert(!used.has(physical), `[Network] Name collision for "${name}"`);
			used.add(physical);

			const remote = new Instance(className);
			remote.Name = physical;
			remote.Parent = folder;
			remotes.set(`${className}:${name}`, remote);
		};

		for (const name of NETWORK_EVENTS) add("RemoteEvent", name);
		for (const name of NETWORK_FUNCTIONS) add("RemoteFunction", name);

		// Parent ставим последним: клиент получает папку сразу со всеми ремоутами
		folder.Parent = ReplicatedStorage;
		root = folder;
		print("[Network] Initialized");
	} else {
		root = ReplicatedStorage.WaitForChild(rootName) as Folder;
	}

	return root;
}

function getRemote(name: string, className: RemoteClass) {
	const key = `${className}:${name}`;
	let remote = remotes.get(key);

	if (!remote) {
		const folder = ensureRoot();
		remote = remotes.get(key) ?? folder.WaitForChild(physicalName(className, name), 10);
		assert(remote, `Network object "${name}" does not exist`);
		assert(remote.IsA(className), `Network object "${name}" must be a ${className}`);
		remotes.set(key, remote);
	}

	return remote;
}

export const Network = {
	initialize() {
		assert(RunService.IsServer(), "Network.initialize() is server-only");
		ensureRoot();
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