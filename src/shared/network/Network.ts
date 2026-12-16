// shared/network/Network.ts
import { Players, RunService, ReplicatedStorage } from "@rbxts/services";
import { Connector } from "shared/Connector";
import { allowCall } from "shared/utils/RateLimiter";
import {
	CLIENT_EVENTS,
	ClientEvents,
	DEFAULT_RATE_LIMIT,
	FUNCTIONS,
	FUNCTION_VALIDATORS,
	Functions,
	RATE_LIMITS,
	SERVER_EVENTS,
	SERVER_EVENT_VALIDATORS,
	ServerEvents,
} from "./Events";

type RemoteClass = "RemoteEvent" | "RemoteFunction";

// This only obfuscates Instance names. It is not encryption and does not hide payloads from the client.
// Security comes from server-side validation, authorization and rate limits below.
const SALT = "#@!$%&*()_+|}{:?><,./;'[]=-`~";

// Логическое имя ("DataUpdate") -> 16 hex-символов. Детерминированно.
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
/** В Studio пишем в Output каждый входящий вызов клиента (кроме Click: он слишком частый). */
const DEBUG_NETWORK = RunService.IsStudio();

const remotes = new Map<string, Instance>();
const invokeNames = new Set<string>();
let lifecycle = new Connector();
let root: Folder | undefined;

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

		for (const [name] of pairs(CLIENT_EVENTS)) add("RemoteEvent", name as string);
		for (const [name] of pairs(SERVER_EVENTS)) add("RemoteEvent", name as string);
		for (const [name] of pairs(FUNCTIONS)) add("RemoteFunction", name as string);

		// Parent последним: клиент получает папку сразу со всеми ремоутами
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

	// ---------- Сервер -> клиент ----------

	onClient<K extends keyof ClientEvents>(name: K, callback: (...args: ClientEvents[K]) => void) {
		const event = getRemote(name, "RemoteEvent") as RemoteEvent;
		return lifecycle.own(event.OnClientEvent.Connect(callback));
	},

	fireClient<K extends keyof ClientEvents>(name: K, player: Player, ...args: ClientEvents[K]) {
		const event = getRemote(name, "RemoteEvent") as RemoteEvent;
		event.FireClient(player, ...args);
	},

	fireAllClients<K extends keyof ClientEvents>(name: K, ...args: ClientEvents[K]) {
		const event = getRemote(name, "RemoteEvent") as RemoteEvent;
		event.FireAllClients(...args);
	},

	// ---------- Клиент -> сервер ----------

	/**
	 * Вызов проходит два фильтра: лимит частоты (сверх лимита молча отбрасывается)
	 * и валидатор аргументов из Events.ts (невалидный вызов отбрасывается с warn).
	 */
	onServer<K extends keyof ServerEvents>(name: K, callback: (player: Player, ...args: ServerEvents[K]) => void) {
		const event = getRemote(name, "RemoteEvent") as RemoteEvent;
		const validate = SERVER_EVENT_VALIDATORS[name] as (args: unknown[]) => boolean;
		const limit = RATE_LIMITS[name] ?? DEFAULT_RATE_LIMIT;

		return lifecycle.own(event.OnServerEvent.Connect((player: Player, ...args: unknown[]) => {
			if (!player.IsDescendantOf(Players)) return;
			if (!allowCall(player, name, limit)) {
				if (DEBUG_NETWORK && name !== "Click") warn(`[Network] Rate limit: dropped "${name}" from ${player.Name}`);
				return;
			}
			if (!validate(args)) {
				warn(`[Network] Dropped invalid "${name}" from ${player.Name}`);
				return;
			}
			const [ok, err] = pcall(() => callback(player, ...(args as unknown as ServerEvents[K])));
			if (!ok) warn(`[Network] Handler "${name}" failed for ${player.Name}: ${tostring(err)}`);
		}));
	},

	fireServer<K extends keyof ServerEvents>(name: K, ...args: ServerEvents[K]) {
		const event = getRemote(name, "RemoteEvent") as RemoteEvent;
		event.FireServer(...args);
	},

	// ---------- Клиент -> сервер с ответом ----------

	/** Те же фильтры, что в onServer. Отброшенный вызов возвращает клиенту nil. */
	onServerInvoke<K extends keyof Functions>(
		name: K,
		callback: (player: Player, ...args: Functions[K]["Args"]) => Functions[K]["Return"],
	) {
		const fn = getRemote(name, "RemoteFunction") as RemoteFunction;
		const validate = FUNCTION_VALIDATORS[name] as (args: unknown[]) => boolean;
		const limit = RATE_LIMITS[name] ?? DEFAULT_RATE_LIMIT;

		invokeNames.add(name as string);
		fn.OnServerInvoke = (player: Player, ...args: unknown[]) => {
			if (!player.IsDescendantOf(Players)) return undefined;
			if (!allowCall(player, name, limit)) return undefined;
			if (!validate(args)) {
				warn(`[Network] Dropped invalid invoke "${name}" from ${player.Name}`);
				return undefined;
			}
			const [ok, result] = pcall(() => callback(player, ...(args as unknown as Functions[K]["Args"])));
			if (!ok) {
				warn(`[Network] Invoke "${name}" failed for ${player.Name}: ${tostring(result)}`);
				return undefined;
			}
			return result;
		};
	},

	invokeServer<K extends keyof Functions>(name: K, ...args: Functions[K]["Args"]): Functions[K]["Return"] {
		const fn = getRemote(name, "RemoteFunction") as RemoteFunction;
		return fn.InvokeServer(...args) as Functions[K]["Return"];
	},

	/** Disconnect every event listener and release every invoke callback registered by this runtime. */
	shutdown() {
		lifecycle.dispose();
		lifecycle = new Connector();
		if (RunService.IsServer()) {
			for (const name of invokeNames) {
				const fn = remotes.get(`RemoteFunction:${name}`);
				if (fn && fn.IsA("RemoteFunction")) fn.OnServerInvoke = undefined;
			}
		}
		invokeNames.clear();
	},
};
