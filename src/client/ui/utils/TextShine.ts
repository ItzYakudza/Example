import { RunService } from "@rbxts/services";

interface TextShineEffect {
	gradient: UIGradient;
	destroyingConnection: RBXScriptConnection;
	animationConnection: RBXScriptConnection;
	phase: number;
	speed: number;
}

const effects = new Map<TextLabel, TextShineEffect>();
const WHITE = Color3.fromRGB(255, 255, 255);
const SHINE_COLORS = new ColorSequence([
	new ColorSequenceKeypoint(0, Color3.fromRGB(58, 65, 82)),
	new ColorSequenceKeypoint(0.39, Color3.fromRGB(58, 65, 82)),
	new ColorSequenceKeypoint(0.465, Color3.fromRGB(170, 185, 210)),
	new ColorSequenceKeypoint(0.5, WHITE),
	new ColorSequenceKeypoint(0.535, Color3.fromRGB(170, 185, 210)),
	new ColorSequenceKeypoint(0.61, Color3.fromRGB(58, 65, 82)),
	new ColorSequenceKeypoint(1, Color3.fromRGB(58, 65, 82)),
]);

/** Sweeps a soft white highlight from left to right across text without changing its base color. */
export const TextShine = {
	Apply(target: TextLabel, speed = 0.48): () => void {
		this.Stop(target);

		const gradient = new Instance("UIGradient");
		gradient.Name = "TextShineGradient";
		gradient.Color = SHINE_COLORS;
		gradient.Rotation = 0;
		gradient.Offset = new Vector2(-1, 0);
		gradient.Parent = target;

		const effect: TextShineEffect = {
			gradient,
			phase: 0,
			speed: math.max(speed, 0),
			destroyingConnection: target.Destroying.Connect(() => this.Stop(target)),
			animationConnection: undefined!,
		};
		effect.animationConnection = RunService.RenderStepped.Connect(deltaTime => {
			effect.phase = (effect.phase + deltaTime * effect.speed) % 1;
			gradient.Offset = new Vector2(-1 + effect.phase * 2, 0);
		});
		effects.set(target, effect);
		return () => this.Stop(target);
	},

	Stop(target: TextLabel): void {
		const effect = effects.get(target);
		if (!effect) return;
		effects.delete(target);
		effect.destroyingConnection.Disconnect();
		effect.animationConnection.Disconnect();
		effect.gradient.Destroy();
	},

	StopAll(): void {
		const targets: TextLabel[] = [];
		for (const [target] of effects) targets.push(target);
		for (const target of targets) this.Stop(target);
	},
};
