// server/tests/ServerNetworkTests.ts
import { HttpService, Players } from "@rbxts/services";
import { Network } from "shared/network/Network";
import {
	ACTION_AMOUNT,
	DATA_DELTA,
	NETWORK_TESTS_ENABLED,
	PAYLOAD_NUMBERS,
	PAYLOAD_TEXT,
	PING_TEXT,
	PongStage,
	TEST_NAMES,
	TEST_ORDER,
	TEST_TIMEOUT,
	TestActionMessage,
	TestLog,
	TestPing,
	TestPong,
	arraysEqual,
	waitUntil,
} from "shared/tests/TestShared";
import { PlayerDataService } from "../services/PlayerDataService";
import { PlayerService } from "../services/PlayerService";

interface Session {
	Inbox: Map<string, TestPong>;
	Action?: { Id: string; Amount: number; Before: number; After: number };
	Results: Map<string, boolean>;
}

const sessions = new Map<Player, Session>();
let started = false;

function getSession(player: Player): Session {
	let session = sessions.get(player);
	if (!session) {
		session = { Inbox: new Map(), Results: new Map() };
		sessions.set(player, session);
	}
	return session;
}

function newId(): string {
	return HttpService.GenerateGUID(false);
}

function waitForPong(session: Session, stage: PongStage, id: string): TestPong | undefined {
	const found = waitUntil(TEST_TIMEOUT, () => session.Inbox.get(stage)?.Id === id);
	return found ? session.Inbox.get(stage) : undefined;
}

function record(session: Session, name: string, ok: boolean, detail: string) {
	session.Results.set(name, ok);
	if (ok) TestLog.pass(name, detail);
	else TestLog.fail(name, detail);
}

// ---------- T1: сервер -> клиент ----------
function testServerToClient(player: Player, session: Session) {
	const name = TEST_NAMES.ServerToClient;
	const id = newId();
	const msg: TestPing = { Stage: "S2C", Id: id, Text: PING_TEXT };

	TestLog.step(name, `fire TestPing(S2C) id=${id}`);
	Network.fireClient("TestPing", player, msg);

	const ack = waitForPong(session, "S2C_ACK", id);
	if (!ack) return record(session, name, false, `клиент не ответил за ${TEST_TIMEOUT}s`);
	if (!ack.Ok) return record(session, name, false, `клиент отклонил payload: ${ack.Reason ?? "?"}`);
	record(session, name, true, `клиент получил и подтвердил id=${id}`);
}

// ---------- T2: клиент -> сервер ----------
function testClientToServer(player: Player, session: Session) {
	const name = TEST_NAMES.ClientToServer;
	const id = newId();
	const msg: TestPing = { Stage: "C2S_GO", Id: id };

	TestLog.step(name, `просим клиента отправить payload (TestPing C2S_GO) id=${id}`);
	Network.fireClient("TestPing", player, msg);

	const pong = waitForPong(session, "C2S", id);
	if (!pong) return record(session, name, false, `payload от клиента не пришёл за ${TEST_TIMEOUT}s`);
	if (pong.Text !== PAYLOAD_TEXT) return record(session, name, false, `Text: ожидали "${PAYLOAD_TEXT}", пришло "${pong.Text}"`);
	if (!arraysEqual(pong.Numbers, PAYLOAD_NUMBERS)) return record(session, name, false, "Numbers не совпали");
	if (pong.Flag !== true) return record(session, name, false, "Flag не совпал");
	record(session, name, true, `payload дошёл целым: text="${pong.Text}", numbers=${pong.Numbers!.size()} шт.`);
}

// ---------- T3: сервер -> данные -> обновление -> клиент ----------
function testDataUpdate(player: Player, session: Session) {
	const name = TEST_NAMES.DataUpdate;
	const id = newId();

	if (!PlayerDataService.getData(player)) return record(session, name, false, "у игрока нет профиля на сервере");

	TestLog.step(name, `просим клиента ждать DataUpdate Tokens +${DATA_DELTA} id=${id}`);
	const msg: TestPing = { Stage: "DATA_EXPECT", Id: id, Delta: DATA_DELTA };
	Network.fireClient("TestPing", player, msg);

	const ready = waitForPong(session, "DATA_READY", id);
	if (!ready) return record(session, name, false, `клиент не подтвердил готовность за ${TEST_TIMEOUT}s`);
	if (!ready.Ok) return record(session, name, false, `клиент не готов: ${ready.Reason ?? "?"}`);

	// Следующие 3 строки без yield: before/expected не успеют измениться
	const before = PlayerDataService.getData(player)!.Tokens;
	const sent = PlayerDataService.increment(player, ["Tokens"], DATA_DELTA);
	const expected = PlayerDataService.getData(player)?.Tokens;

	if (!sent || expected === undefined) return record(session, name, false, "PlayerDataService.increment вернул false");
	TestLog.step(name, `данные на сервере: Tokens ${before} → ${expected}, DataUpdate отправлен`);

	const ack = waitForPong(session, "DATA_ACK", id);
	if (!ack) return record(session, name, false, `клиент не подтвердил получение за ${TEST_TIMEOUT}s`);
	if (!ack.Ok) return record(session, name, false, `клиент: ${ack.Reason ?? "?"}`);
	if (ack.Value !== expected) {
		return record(session, name, false, `значение на клиенте ${ack.Value}, на сервере ${expected}`);
	}
	record(session, name, true, `Tokens ${before} → ${expected}, клиент получил то же значение`);
}

// ---------- T4: клиент -> действие -> сервер -> данные -> обновление -> клиент ----------
function testClientAction(player: Player, session: Session) {
	const name = TEST_NAMES.ClientAction;
	const id = newId();
	// Через getSession(), чтобы TS не «запомнил» undefined и не сузил тип до never ниже
	getSession(player).Action = undefined;

	TestLog.step(name, `просим клиента отправить действие AddTokens +${ACTION_AMOUNT} id=${id}`);
	const msg: TestPing = { Stage: "ACTION_GO", Id: id, Amount: ACTION_AMOUNT };
	Network.fireClient("TestPing", player, msg);

	const done = waitForPong(session, "ACTION_DONE", id);
	if (!done) return record(session, name, false, `клиент не завершил тест за ${TEST_TIMEOUT}s`);
	if (!done.Ok) return record(session, name, false, `клиент: ${done.Reason ?? "?"}`);

	const action = session.Action;
	if (!action || action.Id !== id) return record(session, name, false, "сервер не обработал TestAction");
	if (action.After !== action.Before + action.Amount) {
		return record(session, name, false, `данные: ${action.Before} + ${action.Amount} ≠ ${action.After}`);
	}
	if (done.Value !== action.After) {
		return record(session, name, false, `клиент получил ${done.Value}, на сервере ${action.After}`);
	}
	record(session, name, true, `Tokens ${action.Before} → ${action.After}, клиент получил то же значение`);
}

// ---------- Запуск ----------
function runAll(player: Player) {
	const session = getSession(player);
	TestLog.info(`=== Network tests: ${player.Name} (${player.UserId}) ===`);

	const steps = [testServerToClient, testClientToServer, testDataUpdate, testClientAction];
	for (const step of steps) {
		const [ok, err] = pcall(() => step(player, session));
		if (!ok) TestLog.fail("тест упал с ошибкой", tostring(err));
	}

	let failed = 0;
	for (const name of TEST_ORDER) {
		const ok = session.Results.get(name) === true;
		if (!ok) failed++;
		TestLog.info(`  ${ok ? "✔" : "✘"} ${name}`);
	}

	if (failed === 0) {
		TestLog.info(`=== ВСЕ ${TEST_ORDER.size()} ТЕСТА ПРОШЛИ: ${player.Name} ===`);
	} else {
		warn(`[Test][SERVER] === УПАЛО ${failed} из ${TEST_ORDER.size()}: ${player.Name} ===`);
	}
}

export const ServerNetworkTests = {
	start() {
		if (!NETWORK_TESTS_ENABLED || started) return;
		started = true;
		TestLog.info("Network tests включены (только Studio)");

		// Клиент -> сервер: ответы на пинги
		Network.onServer("TestPong", (player: Player, ...args: unknown[]) => {
			const raw = args[0];
			if (!typeIs(raw, "table")) return;
			const pong = raw as unknown as TestPong;
			if (!typeIs(pong.Stage, "string") || !typeIs(pong.Id, "string")) return;

			getSession(player).Inbox.set(pong.Stage, pong);
			TestLog.info(`recv TestPong stage=${pong.Stage} id=${pong.Id}`);
		});

		// Клиент -> сервер: "действие", меняющее данные (T4)
		Network.onServer("TestAction", (player: Player, ...args: unknown[]) => {
			const raw = args[0];
			if (!typeIs(raw, "table")) return;
			const msg = raw as unknown as TestActionMessage;

			// Валидация: этот обработчик существует только в Studio, но всё равно проверяем
			if (!typeIs(msg.Id, "string") || msg.Action !== "AddTokens") return;
			if (!typeIs(msg.Amount, "number") || msg.Amount <= 0 || msg.Amount > 1000) return;

			const before = PlayerDataService.getData(player)?.Tokens;
			const ok = PlayerDataService.increment(player, ["Tokens"], msg.Amount);
			const after = PlayerDataService.getData(player)?.Tokens;

			TestLog.info(`recv TestAction AddTokens +${msg.Amount}: Tokens ${before} → ${after} (ok=${ok})`);
			if (ok && before !== undefined && after !== undefined) {
				getSession(player).Action = { Id: msg.Id, Amount: msg.Amount, Before: before, After: after };
			}
		});

		// Запускаем тесты, когда клиент прислал ClientReady и данные загружены
		PlayerService.PlayerReady.Event.Connect((player: Player) => {
			task.spawn(() => runAll(player));
		});
		for (const player of PlayerService.getReadyPlayers()) {
			task.spawn(() => runAll(player));
		}

		Players.PlayerRemoving.Connect((player: Player) => {
			sessions.delete(player);
		});
	},
};