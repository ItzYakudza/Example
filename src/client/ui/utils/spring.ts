import { onFrame } from "client/ui/utils/frameLoop";

/** Damped spring state. `omega` (rad/s) sets speed, `ratio` sets bounce: 1 = no overshoot, ~0.45 = juicy pop. */
export interface SpringState {
	value: number;
	velocity: number;
	target: number;
}

const SUBSTEP = 1 / 120;
const MAX_FRAME = 0.1;

/** Semi-implicit Euler with fixed substeps, so large frame times cannot make the spring explode. */
export function advanceSpring(state: SpringState, omega: number, ratio: number, deltaTime: number): void {
	let remaining = math.min(deltaTime, MAX_FRAME);
	const stiffness = omega * omega;
	const damping = 2 * ratio * omega;
	while (remaining > 0) {
		const dt = math.min(remaining, SUBSTEP);
		remaining -= dt;
		state.velocity += (stiffness * (state.target - state.value) - damping * state.velocity) * dt;
		state.value += state.velocity * dt;
	}
}

export function springSettled(state: SpringState, distance = 0.0005, speed = 0.01): boolean {
	return math.abs(state.target - state.value) < distance && math.abs(state.velocity) < speed;
}

export interface SpringAnimator {
	/** Moves the target; the value follows with spring motion. */
	set(target: number): void;
	/** Adds an instant velocity impulse (a "bump"). */
	kick(velocity: number): void;
	/** Jumps to a value with no motion and makes it the target. */
	snap(value: number): void;
	get(): number;
	destroy(): void;
}

/**
 * Self-driving spring on the shared UI frame loop. It only holds a frame callback while it is moving,
 * so idle springs cost nothing. Call `destroy` from the owner's cleanup.
 */
export function createSpring(
	initial: number,
	omega: number,
	ratio: number,
	onUpdate: (value: number) => void,
): SpringAnimator {
	const state: SpringState = { value: initial, velocity: 0, target: initial };
	let stopFrame: (() => void) | undefined;
	let destroyed = false;

	const stop = () => {
		stopFrame?.();
		stopFrame = undefined;
	};
	const run = () => {
		if (destroyed || stopFrame !== undefined) return;
		stopFrame = onFrame((deltaTime) => {
			advanceSpring(state, omega, ratio, deltaTime);
			if (springSettled(state)) {
				state.value = state.target;
				state.velocity = 0;
				stop();
			}
			onUpdate(state.value);
		});
	};

	return {
		set(target: number) {
			if (destroyed) return;
			state.target = target;
			if (!springSettled(state)) run();
		},
		kick(velocity: number) {
			if (destroyed) return;
			state.velocity += velocity;
			run();
		},
		snap(value: number) {
			if (destroyed) return;
			stop();
			state.value = value;
			state.target = value;
			state.velocity = 0;
			onUpdate(value);
		},
		get() {
			return state.value;
		},
		destroy() {
			destroyed = true;
			stop();
		},
	};
}