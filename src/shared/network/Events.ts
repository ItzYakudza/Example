// shared/network/Events.ts
// Единственное место, где описаны сетевые события и функции.
// Добавил событие: описал тип аргументов, внёс в реестр, для вызовов от клиента добавил валидатор.
import { PlayerData } from "shared/data/PlayerData";
import { isRebirthOption } from "shared/config/Economy";
import { isUpgradeId } from "shared/config/Upgrades";
import { RateLimit } from "shared/utils/RateLimiter";
import { DataAction, StateAction } from "./Actions";

// ---------- Типы ----------

/** Сервер -> клиент. Слушаем: Network.onClient, шлём: Network.fireClient / fireAllClients. */
export interface ClientEvents {
	DataUpdate: [action: DataAction];
	StateUpdate: [action: StateAction];
	/** Крит-клик: сколько кликов он принёс (обычный прирост приходит через DataUpdate). */
	CritClick: [amount: number];
	/** Глобальное событие сервера. secondsLeft <= 0: событие закончилось. */
	GlobalEvent: [name: string, secondsLeft: number, multiplier: number];
}

/** Клиент -> сервер. Слушаем: Network.onServer, шлём: Network.fireServer. */
export interface ServerEvents {
	ResetData: [];
	Click: [];
	/** Просьба сделать count ребертов подряд (count из REBIRTH_OPTIONS). Условия проверяет сервер, ответ приходит обычным DataUpdate. */
	Rebirth: [count: number];
	/** Купить следующий уровень апгрейда за гемы. */
	BuyUpgrade: [id: string];
	/** Включить или выключить автокликер (нужен купленный апгрейд). */
	SetAuto: [which: string, enabled: boolean];
}

export interface RedeemResult {
	Success: boolean;
	Message: string;
}

export interface SpinResult {
	Success: boolean;
	Message: string;
	/** Индекс выигранного приза в SPIN_PRIZES (0-based), когда Success. */
	PrizeIndex: number;
}

export interface DailyResult {
	Success: boolean;
	Message: string;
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
	/** undefined, если вызов отброшен лимитом частоты. */
	RedeemCode: FunctionDef<[code: string], RedeemResult | undefined>;
	/** Крутит Lucky Spin. undefined, если вызов отброшен лимитом частоты. */
	Spin: FunctionDef<[], SpinResult | undefined>;
	/** Забирает ежедневную награду. undefined, если вызов отброшен лимитом частоты. */
	ClaimDaily: FunctionDef<[], DailyResult | undefined>;
}

// ---------- Реестры ----------
// Тип { [K in keyof X]: true } не даст забыть событие: пропуск = ошибка компиляции.

export const CLIENT_EVENTS: { readonly [K in keyof ClientEvents]: true } = {
	DataUpdate: true,
	StateUpdate: true,
	CritClick: true,
	GlobalEvent: true,
};

export const SERVER_EVENTS: { readonly [K in keyof ServerEvents]: true } = {
	ResetData: true,
	Click: true,
	Rebirth: true,
	BuyUpgrade: true,
	SetAuto: true,
};

export const FUNCTIONS: { readonly [K in keyof Functions]: true } = {
	RequestDataSnapshot: true,
	GetPlayerData: true,
	RedeemCode: true,
	Spin: true,
	ClaimDaily: true,
};

// ---------- Валидаторы входящих данных (всё, что приходит от клиента, не доверенное) ----------

type Validator<A extends unknown[]> = (args: unknown[]) => args is A;

export const SERVER_EVENT_VALIDATORS: { readonly [K in keyof ServerEvents]: Validator<ServerEvents[K]> } = {
	ResetData: (args): args is [] => args.size() === 0,
	Click: (args): args is [] => args.size() === 0,
	BuyUpgrade: (args): args is [string] => args.size() === 1 && typeIs(args[0], "string") && isUpgradeId(args[0]),
	SetAuto: (args): args is [string, boolean] => args.size() === 2 && (args[0] === "Base" || args[0] === "Fast") && typeIs(args[1], "boolean"),
	Rebirth: (args): args is [number] => args.size() === 1 && typeIs(args[0], "number") && isRebirthOption(args[0]),
};

export const FUNCTION_VALIDATORS: { readonly [K in keyof Functions]: Validator<Functions[K]["Args"]> } = {
	RequestDataSnapshot: (args): args is [] => args.size() === 0,
	Spin: (args): args is [] => args.size() === 0,
	ClaimDaily: (args): args is [] => args.size() === 0,
	RedeemCode: (args): args is [string] => args.size() === 1 && typeIs(args[0], "string") && args[0].size() <= 40,
	GetPlayerData: (args): args is [number] => args.size() === 1 && typeIs(args[0], "number") && args[0] > 0 && args[0] < 2 ** 53 && math.floor(args[0]) === args[0],
};

// ---------- Лимиты частоты (вызовы клиента сверх лимита молча отбрасываются) ----------

export const DEFAULT_RATE_LIMIT: RateLimit = { PerSecond: 20, Burst: 40 };

export const RATE_LIMITS: { readonly [K in keyof ServerEvents | keyof Functions]?: RateLimit } = {
	Click: { PerSecond: 25, Burst: 40 },
	Rebirth: { PerSecond: 5, Burst: 10 },
	BuyUpgrade: { PerSecond: 5, Burst: 10 },
	SetAuto: { PerSecond: 2, Burst: 5 },
	RedeemCode: { PerSecond: 1, Burst: 3 },
	Spin: { PerSecond: 1, Burst: 2 },
	ClaimDaily: { PerSecond: 1, Burst: 2 },
	RequestDataSnapshot: { PerSecond: 1, Burst: 5 },
	GetPlayerData: { PerSecond: 1, Burst: 4 },
};
