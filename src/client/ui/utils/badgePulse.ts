import { cleanup } from "@rbxts/vide";

interface PulseEntry {
	frame: Frame;
	baseSize: UDim2;
}

const entries = new Set<PulseEntry>();
let running = false;

const PULSE_DURATION = 0.45;
const PULSE_INTERVAL = 1.6;
const UPDATE_INTERVAL = 1 / 30;

/** One shared scheduler animates every registered availability badge. */
function startPulseScheduler() {
	if (running) return;
	running = true;

	task.spawn(() => {
		const startedAt = os.clock();

		while (entries.size() > 0) {
			const now = os.clock();
			const phase = (now - startedAt) % PULSE_INTERVAL;
			const progress = phase / PULSE_DURATION;
			const active = phase < PULSE_DURATION;
			const eased = active ? 1 - math.pow(1 - progress, 3) : 1;

			for (const entry of entries) {
				const { frame, baseSize } = entry;
				if (!frame.Parent) {
					entries.delete(entry);
					continue;
				}

				if (!frame.Visible || !active) {
					frame.Size = baseSize;
					frame.BackgroundTransparency = 1;
					continue;
				}

				const scale = 1 + 1.15 * eased;
				frame.Size = new UDim2(
					baseSize.X.Scale * scale,
					baseSize.X.Offset * scale,
					baseSize.Y.Scale * scale,
					baseSize.Y.Offset * scale,
				);
				frame.BackgroundTransparency = 0.48 + 0.52 * eased;
			}

			task.wait(UPDATE_INTERVAL);
		}

		running = false;
	});
}

/** Registers a badge pulse in the shared scheduler; no per-badge animation loop. */
export function attachBadgePulse(pulse: Frame) {
	const entry: PulseEntry = {
		frame: pulse,
		baseSize: pulse.Size,
	};
	entries.add(entry);
	startPulseScheduler();

	cleanup(() => {
		entries.delete(entry);
	});
}
