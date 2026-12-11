import { cleanup } from "@rbxts/vide";

interface PulseEntry {
	frame: Frame;
	scale: UIScale;
	wasVisible: boolean;
	pulseStartedAt: number;
}

const entries = new Set<PulseEntry>();
let running = false;

const PULSE_DURATION = 0.45;
const PULSE_INTERVAL = 1.6;
const UPDATE_INTERVAL = 1 / 30;

/** Checks the badge and its GuiObject ancestors, not just the badge's own Visible flag. */
function isEffectivelyVisible(frame: Frame): boolean {
	let current: Instance | undefined = frame;
	while (current) {
		if (current.IsA("GuiObject") && !current.Visible) return false;
		current = current.Parent ?? undefined;
	}
	return true;
}

/** One shared scheduler animates every registered availability badge. */
function startPulseScheduler() {
	if (running) return;
	running = true;

	task.spawn(() => {
		while (entries.size() > 0) {
			const now = os.clock();

			for (const entry of entries) {
				const { frame, scale } = entry;
				if (!frame.Parent || !scale.Parent) {
					// Components can register before Vide attaches them to the UI tree.
					// Keep the entry briefly so late-mounted badges are not discarded.
					if (now - entry.pulseStartedAt > 1) entries.delete(entry);
					continue;
				}

				const visible = isEffectivelyVisible(frame);
				if (visible && !entry.wasVisible) {
					// Start immediately when a badge (or one of its parents) appears.
					entry.pulseStartedAt = now;
				}
				entry.wasVisible = visible;

				if (!visible) {
					scale.Scale = 1;
					frame.BackgroundTransparency = 1;
					continue;
				}

				const phase = (now - entry.pulseStartedAt) % PULSE_INTERVAL;
				if (phase >= PULSE_DURATION) {
					scale.Scale = 1;
					frame.BackgroundTransparency = 1;
					continue;
				}

				const progress = phase / PULSE_DURATION;
				const eased = 1 - math.pow(1 - progress, 3);
				scale.Scale = 1 + 1.15 * eased;
				frame.BackgroundTransparency = 0.48 + 0.52 * eased;
			}

			task.wait(UPDATE_INTERVAL);
		}

		running = false;
	});
}

/** Registers a badge in the single shared scheduler; UIScale preserves AutomaticSize. */
export function attachBadgePulse(pulse: Frame) {
	const scale = new Instance("UIScale");
	scale.Name = "SharedPulseScale";
	scale.Scale = 1;
	scale.Parent = pulse;

	const entry: PulseEntry = {
		frame: pulse,
		scale,
		wasVisible: false,
		pulseStartedAt: os.clock(),
	};
	entries.add(entry);
	startPulseScheduler();

	cleanup(() => {
		entries.delete(entry);
	});
}
