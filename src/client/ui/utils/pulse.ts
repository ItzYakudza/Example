import { cleanup, source } from "@rbxts/vide";
import { onFrame } from "client/ui/utils/frameLoop";

/** Smooth breathing value driven by a shared frame callback. */
export function usePulse(speed: number, amplitude: number): () => number {
	const value = source(1);
	let phase = 0;
	const stop = onFrame((deltaTime) => {
		phase = (phase + deltaTime * speed) % (2 * math.pi);
		value(1 + math.sin(phase) * amplitude);
	});
	cleanup(stop);
	return value;
}
