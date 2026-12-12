import { UserInputService } from "@rbxts/services";

type ReleaseCallback = (input: InputObject) => void;

interface Entry {
	Run: ReleaseCallback;
	Active: boolean;
}

let entries: Entry[] = [];
let connection: RBXScriptConnection | undefined;

function step(input: InputObject) {
	if (input.UserInputType !== Enum.UserInputType.MouseButton1 && input.UserInputType !== Enum.UserInputType.Touch) return;
	const current = entries;
	for (const entry of current) if (entry.Active) entry.Run(input);
}

/** One shared release listener for mouse and touch input. */
export function onPointerRelease(callback: ReleaseCallback): () => void {
	const entry: Entry = { Run: callback, Active: true };
	entries = [...entries, entry];
	if (connection === undefined) connection = UserInputService.InputEnded.Connect(step);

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
