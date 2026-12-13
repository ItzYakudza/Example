import { RunService } from "@rbxts/services";
import { Theme } from "client/ui/theme/Theme";

interface RainbowEffect {
	gradient: UIGradient;
	connection: RBXScriptConnection;
	animationConnection: RBXScriptConnection;
	phase: number;
	speed: number;
}

const effects = new Map<Instance, RainbowEffect>();

const SAMPLE_COUNT = 24;

function sampleColor(sequence: ColorSequence, time: number): Color3 {
	const keypoints = sequence.Keypoints;
	const position = ((time % 1) + 1) % 1;

	let previous = keypoints[0];
	let isFirst = true;

	for (const nextPoint of keypoints) {
		if (isFirst) {
			isFirst = false;
			continue;
		}

		if (position <= nextPoint.Time) {
			const alpha = (position - previous.Time) / (nextPoint.Time - previous.Time);
			return previous.Value.Lerp(nextPoint.Value, alpha);
		}

		previous = nextPoint;
	}

	return previous.Value;
}

function updateGradient(effect: RainbowEffect): void {
	const keypoints = new Array<ColorSequenceKeypoint>();

	for (let index = 0; index <= SAMPLE_COUNT; index++) {
		const position = index / SAMPLE_COUNT;
		const color = sampleColor(Theme.gradients.rainbow, position - effect.phase);
		keypoints.push(new ColorSequenceKeypoint(position, color));
	}

	effect.gradient.Color = new ColorSequence(keypoints);
}

/**
 * Applies the shared Theme rainbow gradient to text, a UIStroke, or a GuiObject.
 * Speed is measured in full left-to-right sweeps per second.
 */
export const Rainbow = {
	Apply(target: TextLabel | UIStroke | GuiObject, speed = 0.35): () => void {
		this.Stop(target);

		const gradient = new Instance("UIGradient");
		gradient.Name = "RainbowGradient";
		gradient.Rotation = 0;
		gradient.Offset = Vector2.zero;
		gradient.Parent = target;

		const effect: RainbowEffect = {
			gradient,
			phase: 0,
			speed: math.max(speed, 0),
			connection: target.Destroying.Connect(() => this.Stop(target)),
			animationConnection: undefined!,
		};

		updateGradient(effect);
		effect.animationConnection = RunService.RenderStepped.Connect((deltaTime) => {
			effect.phase = (effect.phase + deltaTime * effect.speed) % 1;
			updateGradient(effect);
		});

		effects.set(target, effect);

		return () => this.Stop(target);
	},

	Stop(target: Instance): void {
		const effect = effects.get(target);
		if (!effect) return;

		effects.delete(target);
		effect.connection.Disconnect();
		effect.animationConnection.Disconnect();
		effect.gradient.Destroy();
	},

	StopAll(): void {
		for (const [target] of effects) this.Stop(target);
	},
};
