// shared/network/Events.ts
// Единственное место, где описаны сетевые события и функции.
// Добавил событие: описал тип аргументов, внёс в реестр, для вызовов от клиента добавил валидатор.
import { PlayerData } from "shared/data/PlayerData";
import { isRebirthOption } from "shared/config/Economy";
import { RateLimit } from "shared/utils/RateLimiter";
import { DataAction, StateAction } from "./Actions";

// ---------- Типы ----------

/** Сервер -> клиент. Слушаем: Network.onClient, шлём: Network.fireClient / fireAllClients. */
export interface ClientEvents {
	DataUpdate: [action: DataAction];
	StateUpdate: [action: StateAction];
}

/** Клиент -> сервер. Слушаем: Network.onServer, шлём: Network.fireServer. */
export interface ServerEvents {
	Click: [];
	/** Просьба сделать count ребертов подряд (count из REBIRTH_OPTIONS). Условия проверяет сервер, ответ приходит обычным DataUpdate. */
	Rebirth: [count: number];
}

export interface FunctionDef<A extends unknown[], R> {
	Args: A;
	Return: R;
}

/** Клиент -> сервер с ответом. Слушаем: Network.onServerInvoke, зовём: Network.invokeServer. */
export interface Functions {
	/** Сервер дожидается загрузки профиля и присылает DataUpdate/StateUpdate с типом Init. */
	RequestDataSnapshot: FunctionDef<[], boolean>;
	GetPlayerData: FunctionDef<[userId: number], PlayerData | undefined>;
}

// ---------- Реестры ----------
// Тип { [K in keyof X]: true } не даст забыть событие: пропуск = ошибка компиляции.

export const CLIENT_EVENTS: { readonly [K in keyof ClientEvents]: true } = {
	DataUpdate: true,
	StateUpdate: true,
};

export const SERVER_EVENTS: { readonly [K in keyof ServerEvents]: true } = {
	Click: true,
	Rebirth: true,
};

export const FUNCTIONS: { readonly [K in keyof Functions]: true } = {
	RequestDataSnapshot: true,
	GetPlayerData: true,
};

// ---------- Валидаторы входящих данных (всё, что приходит от клиента, не доверенное) ----------

type Validator<A extends unknown[]> = (args: unknown[]) => args is A;

export const SERVER_EVENT_VALIDATORS: { readonly [K in keyof ServerEvents]: Validator<ServerEvents[K]> } = {
	Click: (args): args is [] => args.size() === 0,
	Rebirth: (args): args is [number] => args.size() === 1 && typeIs(args[0], "number") && isRebirthOption(args[0]),
};

export const FUNCTION_VALIDATORS: { readonly [K in keyof Functions]: Validator<Functions[K]["Args"]> } = {
	RequestDataSnapshot: (args): args is [] => args.size() === 0,
	GetPlayerData: (args): args is [number] =>
		args.size() === 1 && typeIs(args[0], "number") && args[0] > 0 && args[0] < 2 ** 53 && math.floor(args[0]) === args[0],
};

// ---------- Лимиты частоты (вызовы клиента сверх лимита молча отбрасываются) ----------

export const DEFAULT_RATE_LIMIT: RateLimit = { PerSecond: 20, Burst: 40 };

export const RATE_LIMITS: { readonly [K in keyof ServerEvents | keyof Functions]?: RateLimit } = {
	Click: { PerSecond: 25, Burst: 40 },
	Rebirth: { PerSecond: 1, Burst: 3 },
	RequestDataSnapshot: { PerSecond: 1, Burst: 5 },
	// Ходит в DataStore, поэтому лимит жёсткий
	GetPlayerData: { PerSecond: 1, Burst: 4 },
};
