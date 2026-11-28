// client/tests/ClientNetworkTests.ts
import { Network } from "shared/network/Network";
import { DataAction } from "shared/network/Actions";
import {
	NETWORK_TESTS_ENABLED,
	PAYLOAD_NUMBERS,
	PAYLOAD_TEXT,
	PING_TEXT,
	TEST_NAMES,
	TEST_TIMEOUT,
	TestActionMessage,
	TestLog,
	TestPing,
	TestPong,
	waitUntil,
} from "shared/tests/TestShared";
import { PlayerDataController } from "../controllers/PlayerDataController";

function send(pong: TestPong) {
	Network.fireServer("TestPong", pong);
}

function getTokens(): number | undefined {
	return PlayerDataController.get<number>(["Tokens"]);
}

// Слушает DataUpdate "Tokens" с нужной дельтой. Local = значение у клиента в момент применения.
function listenForTokenDelta(delta: number) {
	const result: { Action?: DataAction; Local?: number } = {};

	const connection = PlayerDataController.onChanged.Event.Connect((_data: unknown, raw: unknown) => {
		const action = raw as DataAction;
		if (
			action.Type === "Set" &&
			action.Delta === delta &&
			action.Path !== undefined &&
			action.Path.size() === 1 &&
			action.Path[0] === "Tokens"
		) {
			result.Action = action;
			result.Local = getTokens();
		}
	});

	return {
		Result: result,
		Stop: () => connection.Disconnect(),
	};
}

// Сервер -> клиент: проверяем payload и подтверждаем
function onServerToClient(msg: TestPing) {
	const name = TEST_NAMES.ServerToClient;
	if (msg.Text !== PING_TEXT) {
		TestLog.fail(name, `Text: ожидали "${PING_TEXT}", пришло "${msg.Text}"`);
		send({ Stage: "S2C_ACK", Id: msg.Id, Ok: false, Reason: "bad text" });
		return;
	}
	TestLog.pass(name, `получен TestPing: "${msg.Text}" id=${msg.Id}`);
	send({ Stage: "S2C_ACK", Id: msg.Id, Ok: true });
}

// Клиент -> сервер: сервер просит прислать payload
function onClientToServer(msg: TestPing) {
	TestLog.step(TEST_NAMES.ClientToServer, `отправляем payload (TestPong C2S) id=${msg.Id}`);
	send({ Stage: "C2S", Id: msg.Id, Text: PAYLOAD_TEXT, Numbers: PAYLOAD_NUMBERS, Flag: true });
}

// Сервер -> данные -> обновление -> клиент
function onDataExpect(msg: TestPing) {
	const name = TEST_NAMES.DataUpdate;
	const delta = msg.Delta ?? 0;

	if (!waitUntil(TEST_TIMEOUT, () => getTokens() !== undefined)) {
		TestLog.fail(name, "данные игрока не пришли на клиент (Init)");
		send({ Stage: "DATA_READY", Id: msg.Id, Ok: false, Reason: "client has no data" });
		return;
	}

	const listener = listenForTokenDelta(delta);
	TestLog.step(name, `ждём DataUpdate Tokens +${delta} (сейчас Tokens=${getTokens()})`);
	send({ Stage: "DATA_READY", Id: msg.Id, Ok: true });

	const got = waitUntil(TEST_TIMEOUT, () => listener.Result.Action !== undefined);
	listener.Stop();

	const action = listener.Result.Action;
	if (!got || !action) {
		TestLog.fail(name, `DataUpdate не пришёл за ${TEST_TIMEOUT}s`);
		send({ Stage: "DATA_ACK", Id: msg.Id, Ok: false, Reason: "no DataUpdate" });
		return;
	}
	if (action.Value !== listener.Result.Local) {
		TestLog.fail(name, `action.Value=${action.Value}, но в данных клиента ${listener.Result.Local}`);
		send({ Stage: "DATA_ACK", Id: msg.Id, Ok: false, Reason: "client data mismatch" });
		return;
	}

	TestLog.pass(name, `DataUpdate применён: Tokens=${action.Value} (+${delta})`);
	send({ Stage: "DATA_ACK", Id: msg.Id, Ok: true, Value: action.Value as number });
}

// Клиент -> действие -> сервер -> данные -> обновление -> клиент
function onActionGo(msg: TestPing) {
	const name = TEST_NAMES.ClientAction;
	const amount = msg.Amount ?? 0;

	if (!waitUntil(TEST_TIMEOUT, () => getTokens() !== undefined)) {
		TestLog.fail(name, "данные игрока не пришли на клиент (Init)");
		send({ Stage: "ACTION_DONE", Id: msg.Id, Ok: false, Reason: "client has no data" });
		return;
	}

	const before = getTokens()!;
	const listener = listenForTokenDelta(amount);

	TestLog.step(name, `шлём действие TestAction AddTokens +${amount} (сейчас Tokens=${before})`);
	const action: TestActionMessage = { Id: msg.Id, Action: "AddTokens", Amount: amount };
	Network.fireServer("TestAction", action);

	const got = waitUntil(TEST_TIMEOUT, () => listener.Result.Action !== undefined);
	listener.Stop();

	const update = listener.Result.Action;
	if (!got || !update) {
		TestLog.fail(name, `после действия DataUpdate не пришёл за ${TEST_TIMEOUT}s`);
		send({ Stage: "ACTION_DONE", Id: msg.Id, Ok: false, Reason: "no DataUpdate" });
		return;
	}

	const value = update.Value as number;
	// Основной цикл сервера может добавить ещё +5, поэтому проверяем ">="
	if (value !== listener.Result.Local || value < before + amount) {
		TestLog.fail(name, `Tokens до=${before}, после=${value}, ожидали ≥ ${before + amount}`);
		send({ Stage: "ACTION_DONE", Id: msg.Id, Ok: false, Reason: "bad value" });
		return;
	}

	TestLog.pass(name, `сервер обработал действие и прислал обновление: Tokens ${before} → ${value}`);
	send({ Stage: "ACTION_DONE", Id: msg.Id, Ok: true, Value: value });
}

function handle(msg: TestPing) {
	TestLog.info(`recv TestPing stage=${msg.Stage} id=${msg.Id}`);

	if (msg.Stage === "S2C") onServerToClient(msg);
	else if (msg.Stage === "C2S_GO") onClientToServer(msg);
	else if (msg.Stage === "DATA_EXPECT") onDataExpect(msg);
	else if (msg.Stage === "ACTION_GO") onActionGo(msg);
}

export const ClientNetworkTests = {
	// Вызывать до того, как клиент отправит ClientReady
	init() {
		if (!NETWORK_TESTS_ENABLED) return;
		TestLog.info("Network tests включены (только Studio)");

		Network.onClient("TestPing", (...args: unknown[]) => {
			const msg = args[0] as TestPing;
			task.spawn(() => {
				const [ok, err] = pcall(() => handle(msg));
				if (!ok) TestLog.fail(`handler ${msg.Stage}`, tostring(err));
			});
		});
	},
};