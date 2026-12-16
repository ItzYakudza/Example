import { RunService } from "@rbxts/services";

interface TextShineEffect {
	gradient: UIGradient;
	baseColor: ColorSequence;
	baseRotation: number;
	baseOffset: Vector2;
	connection: RBXScriptConnection;
	phase: number;
	speed: number;
}

const effects = new Map<TextLabel, TextShineEffect>();
const SAMPLE_COUNT = 18;
const SHINE_HALF_WIDTH = 0.12;
const SHINE_STRENGTH = 0.88;

function sampleColor(sequence: ColorSequence, time: number): Color3 {
	const position = math.clamp(time, 0, 1);
	const keypoints = sequence.Keypoints;
	let previous = keypoints[0];

	for (let index = 1; index < keypoints.size(); index++) {
		const nextPoint = keypoints[index];
		if (position <= nextPoint.Time) {
			const alpha = (position - previous.Time) / math.max(nextPoint.Time - previous.Time, 0.0001);
			return previous.Value.Lerp(nextPoint.Value, alpha);
		}
		previous = nextPoint;
	}
	return previous.Value;
}

function updateGradient(effect: TextShineEffect): void {
	const keypoints = new Array<ColorSequenceKeypoint>();
	const center = -0.16 + effect.phase * 1.32;

	for (let index = 0; index <= SAMPLE_COUNT; index++) {
		const position = index / SAMPLE_COUNT;
		const distance = math.abs(position - center);
		const falloff = math.clamp(1 - distance / SHINE_HALF_WIDTH, 0, 1);
		const eased = falloff * falloff * (3 - 2 * falloff);
		const base = sampleColor(effect.baseColor, position);
		keypoints.push(new ColorSequenceKeypoint(position, base.Lerp(Color3.fromRGB(255, 255, 255), eased * SHINE_STRENGTH)));
	}

	effect.gradient.Color = new ColorSequence(keypoints);
}

/** Animates a white highlight inside the existing text gradient, preserving its original colors. */
export const TextShine = {
	Apply(target: TextLabel, gradient: UIGradient, speed = 0.42): () => void {
		this.Stop(target);

		const effect: TextShineEffect = {
			gradient,
			baseColor: gradient.Color,
			baseRotation: gradient.Rotation,
			baseOffset: gradient.Offset,
			phase: 0,
			speed: math.max(speed, 0),
			connection: undefined!,
		};
		gradient.Rotation = 0;
		gradient.Offset = new Vector2(-1, 0);
		updateGradient(effect);

		effect.connection = RunService.RenderStepped.Connect(deltaTime => {
			if (!gradient.Parent || !target.Parent) {
				this.Stop(target);
				return;
			}
			effect.phase = (effect.phase + deltaTime * effect.speed) % 1;
			gradient.Offset = new Vector2(-1 + effect.phase * 2, 0);
			updateGradient(effect);
		});
		effects.set(target, effect);
		return () => this.Stop(target);
	},

	Stop(target: TextLabel): void {
		const effect = effects.get(target);
		if (!effect) return;
		effects.delete(target);
		effect.connection.Disconnect();
		if (effect.gradient.Parent) {
			effect.gradient.Color = effect.baseColor;
			effect.gradient.Rotation = effect.baseRotation;
			effect.gradient.Offset = effect.baseOffset;
		}
	},

	StopAll(): void {
		const targets: TextLabel[] = [];
		for (const [target] of effects) targets.push(target);
		for (const target of targets) this.Stop(target);
	},
};
