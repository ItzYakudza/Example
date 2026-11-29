import { RunService } from "@rbxts/services";
import { cleanup, source } from "@rbxts/vide";

/**
 * Плавное «дыхание» значения вокруг 1: 1 + sin(t * speed) * amplitude.
 * Вызывать внутри компонента (Vide-scope): соединение отключится при размонтировании.
 */
export function usePulse(speed: number, amplitude: number): () => number {
	const value = source(1);
	const start = os.clock();

	const conn = RunService.Heartbeat.Connect(() => {
		value(1 + math.sin((os.clock() - start) * speed) * amplitude);
	});
	cleanup(() => conn.Disconnect());

	return value;
}
