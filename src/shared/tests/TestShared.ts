// shared/tests/TestShared.ts
import { RunService } from "@rbxts/services";

// Поставь false, чтобы тесты не запускались вообще.
// В опубликованной игре они не работают в любом случае (только Studio).
const RUN_NETWORK_TESTS = true;
export const NETWORK_TESTS_ENABLED = RUN_NETWORK_TESTS && RunService.IsStudio();

// ---------- Логирование ----------

const realm = RunService.IsServer() ? "SERVER" : "CLIENT";

export const TestLog = {
	info(message: string) {
		print(`[Test][${realm}] ${message}`);
	},

	step(test: string, message: string) {
		print(`[Test][${realm}] … ${test}: ${message}`);
	},

	pass(test: string, detail?: string) {
		print(`[Test][${realm}] ✔ PASS ${test}${detail !== undefined ? ` — ${detail}` : ""}`);
	},

	fail(test: string, detail: string) {
		warn(`[Test][${realm}] ✘ FAIL ${test} — ${detail}`);
	},
};

// ---------- Протокол тестов ----------

export const TEST_NAMES = {
	ServerToClient: "T1 server → client",
	ClientToServer: "T2 client → server",
	DataUpdate: "T3 server → data → update → client",
	ClientAction: "T4 client → action → server → data → update → client",
} as const;

export const TEST_ORDER = [
	TEST_NAMES.ServerToClient,
	TEST_NAMES.ClientToServer,
	TEST_NAMES.DataUpdate,
	TEST_NAMES.ClientAction,
];

export const TEST_TIMEOUT = 5; // секунд на каждый шаг

export const PING_TEXT = "ping from server";
export const PAYLOAD_TEXT = "привет, сервер";
export const PAYLOAD_NUMBERS = [1, 2, 3];
export const DATA_DELTA = 777; // уникальная дельта для T3 (основной цикл даёт только +5 и +1)
export const ACTION_AMOUNT = 250; // дельта для T4

// Сервер -> клиент (событие TestPing)
export type PingStage = "S2C" | "C2S_GO" | "DATA_EXPECT" | "ACTION_GO";

export interface TestPing {
	Stage: PingStage;
	Id: string;
	Text?: string;
	Delta?: number;
	Amount?: number;
}

// Клиент -> сервер (событие TestPong)
export type PongStage = "S2C_ACK" | "C2S" | "DATA_READY" | "DATA_ACK" | "ACTION_DONE";

export interface TestPong {
	Stage: PongStage;
	Id: string;
	Ok?: boolean;
	Reason?: string;
	Text?: string;
	Numbers?: number[];
	Flag?: boolean;
	Value?: number;
}

// Клиент -> сервер (событие TestAction): "действие", которое меняет данные на сервере
export interface TestActionMessage {
	Id: string;
	Action: "AddTokens";
	Amount: number;
}

// ---------- Утилиты ----------

export function waitUntil(timeout: number, predicate: () => boolean): boolean {
	const start = os.clock();
	while (!predicate()) {
		if (os.clock() - start > timeout) return false;
		task.wait(0.03);
	}
	return true;
}

export function arraysEqual(a: number[] | undefined, b: number[]): boolean {
	if (a === undefined || a.size() !== b.size()) return false;
	for (let i = 0; i < b.size(); i++) {
		if (a[i] !== b[i]) return false;
	}
	return true;
}