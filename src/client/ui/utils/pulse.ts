import { RunService } from "@rbxts/services";
import { cleanup, source } from "@rbxts/vide";

/** Smooth breathing value driven by a local phase; no temporary Value Instance is needed. */
export function usePulse(speed: number, amplitude: number): () => number {
	const value = source(1);
	let phase = 0;
	const connection = RunService.RenderStepped.Connect((deltaTime) => {
		phase = (phase + deltaTime * speed) % (2 * math.pi);
		value(1 + math.sin(phase) * amplitude);
	});
	cleanup(() => connection.Disconnect());
	return value;
}
