import { RunService } from "@rbxts/services";

interface TextShineEffect {
	gradient: UIGradient;
	highlight: TextLabel;
	destroyingConnection: RBXScriptConnection;
	textConnection: RBXScriptConnection;
	animationConnection: RBXScriptConnection;
	phase: number;
	speed: number;
}

const effects = new Map<TextLabel, TextShineEffect>();
const WHITE = Color3.fromRGB(255, 255, 255);

const BAND_TRANSPARENCY = new NumberSequence([
	new NumberSequenceKeypoint(0, 1),
	new NumberSequenceKeypoint(0.39, 1),
	new NumberSequenceKeypoint(0.46, 0.9),
	new NumberSequenceKeypoint(0.5, 0.16),
	new NumberSequenceKeypoint(0.54, 0.9),
	new NumberSequenceKeypoint(0.61, 1),
	new NumberSequenceKeypoint(1, 1),
]);

/** Sweeps a soft white text layer from left to right, preserving the original text color underneath. */
export const TextShine = {
	Apply(target: TextLabel, speed = 0.48): () => void {
		this.Stop(target);

		const highlight = target.Clone();
		highlight.Name = "TextShineHighlight";
		highlight.AutomaticSize = Enum.AutomaticSize.None;
		highlight.Size = UDim2.fromScale(1, 1);
		highlight.Position = UDim2.fromScale(0, 0);
		highlight.AnchorPoint = Vector2.zero;
		highlight.BackgroundTransparency = 1;
		highlight.BorderSizePixel = 0;
		highlight.TextColor3 = WHITE;
		highlight.TextTransparency = 0.04;
		highlight.TextStrokeTransparency = 1;
		highlight.ZIndex = target.ZIndex + 1;
		highlight.Active = false;
		highlight.Selectable = false;
		highlight.Interactable = false;

		for (const child of highlight.GetChildren()) {
			if (child.IsA("UIGradient") || child.IsA("UIStroke")) child.Destroy();
		}
		highlight.Parent = target;

		const gradient = new Instance("UIGradient");
		gradient.Name = "TextShineMask";
		gradient.Color = new ColorSequence(WHITE);
		gradient.Transparency = BAND_TRANSPARENCY;
		gradient.Rotation = 0;
		gradient.Offset = new Vector2(-1, 0);
		gradient.Parent = highlight;

		const effect: TextShineEffect = {
			gradient,
			highlight,
			phase: 0,
			speed: math.max(speed, 0),
			destroyingConnection: target.Destroying.Connect(() => this.Stop(target)),
			textConnection: target.GetPropertyChangedSignal("Text").Connect(() => {
				if (highlight.Parent) highlight.Text = target.Text;
			}),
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
		effect.textConnection.Disconnect();
		effect.animationConnection.Disconnect();
		effect.highlight.Destroy();
	},

	StopAll(): void {
		const targets: TextLabel[] = [];
		for (const [target] of effects) targets.push(target);
		for (const target of targets) this.Stop(target);
	},
};
