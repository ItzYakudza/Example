import { RunService } from "@rbxts/services";

type FrameCallback = (deltaTime: number) => void;

interface Entry {
	Run: FrameCallback;
	Active: boolean;
}

let entries: Entry[] = [];
let connection: RBXScriptConnection | undefined;

function step(deltaTime: number) {
	const current = entries;
	for (const entry of current) if (entry.Active) entry.Run(deltaTime);
}

/** Shared RenderStepped subscription, active only while at least one callback is registered. */
export function onFrame(callback: FrameCallback): () => void {
	const entry: Entry = { Run: callback, Active: true };
	entries = [...entries, entry];
	if (connection === undefined) connection = RunService.RenderStepped.Connect(step);

	return () => {
		if (!entry.Active) return;
		entry.Active = false;
		entries = entries.filter(other => other !== entry);
		if (entries.size() === 0 && connection !== undefined) {
			connection.Disconnect();
			connection = undefined;
		}
	};
}
