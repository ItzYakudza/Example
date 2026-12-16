import { RunService } from "@rbxts/services";

interface TextShineEffect {
	overlay: TextLabel;
	gradient: UIGradient;
	destroyingConnection: RBXScriptConnection;
	textChangedConnection: RBXScriptConnection;
	animationConnection: RBXScriptConnection;
	phase: number;
	speed: number;
}

const effects = new Map<TextLabel, TextShineEffect>();
const WHITE = Color3.fromRGB(255, 255, 255);

const BAND_TRANSPARENCY = new NumberSequence([
	new NumberSequenceKeypoint(0, 1),
	new NumberSequenceKeypoint(0.39, 1),
	new NumberSequenceKeypoint(0.46, 0.62),
	new NumberSequenceKeypoint(0.5, 0.12),
	new NumberSequenceKeypoint(0.54, 0.62),
	new NumberSequenceKeypoint(0.61, 1),
	new NumberSequenceKeypoint(1, 1),
]);

function stopEffect(target: TextLabel, effect: TextShineEffect) {
	if (effects.get(target) !== effect) return;
	effects.delete(target);
	effect.destroyingConnection.Disconnect();
	effect.textChangedConnection.Disconnect();
	effect.animationConnection.Disconnect();
	effect.overlay.Destroy();
}

/** Sweeps a soft white text highlight over the original label without changing its color or opacity. */
export const TextShine = {
	Apply(target: TextLabel, speed = 0.48): () => void {
		this.Stop(target);

		const overlay = new Instance("TextLabel");
		overlay.Name = "TextShineHighlight";
		overlay.Size = UDim2.fromScale(1, 1);
		overlay.Position = UDim2.fromScale(0, 0);
		overlay.BackgroundTransparency = 1;
		overlay.BorderSizePixel = 0;
		overlay.RichText = target.RichText;
		overlay.Text = target.Text;
		overlay.TextSize = target.TextSize;
		overlay.TextScaled = target.TextScaled;
		overlay.TextWrapped = target.TextWrapped;
		overlay.TextTruncate = target.TextTruncate;
		overlay.Font = target.Font;
		overlay.FontFace = target.FontFace;
		overlay.TextXAlignment = target.TextXAlignment;
		overlay.TextYAlignment = target.TextYAlignment;
		overlay.TextTransparency = target.TextTransparency;
		overlay.TextColor3 = WHITE;
		overlay.TextStrokeTransparency = 1;
		overlay.ClipsDescendants = true;
		overlay.Active = false;
		overlay.Interactable = false;
		overlay.Selectable = false;
		overlay.ZIndex = target.ZIndex + 1;
		overlay.Parent = target;

		const gradient = new Instance("UIGradient");
		gradient.Name = "TextShineGradient";
		gradient.Color = new ColorSequence(WHITE);
		gradient.Transparency = BAND_TRANSPARENCY;
		gradient.Rotation = 0;
		gradient.Offset = new Vector2(-1, 0);
		gradient.Parent = overlay;

		const effect: TextShineEffect = {
			overlay,
			gradient,
			phase: 0,
			speed: math.max(speed, 0),
			destroyingConnection: target.Destroying.Connect(() => stopEffect(target, effect)),
			textChangedConnection: target.GetPropertyChangedSignal("Text").Connect(() => {
				if (overlay.Parent) overlay.Text = target.Text;
			}),
			animationConnection: undefined!,
		};
		effect.animationConnection = RunService.RenderStepped.Connect(deltaTime => {
			effect.phase = (effect.phase + deltaTime * effect.speed) % 1;
			gradient.Offset = new Vector2(-1 + effect.phase * 2, 0);
		});
		effects.set(target, effect);
		return () => stopEffect(target, effect);
	},

	Stop(target: TextLabel): void {
		const effect = effects.get(target);
		if (effect) stopEffect(target, effect);
	},

	StopAll(): void {
		const targets: TextLabel[] = [];
		for (const [target] of effects) targets.push(target);
		for (const target of targets) this.Stop(target);
	},
};
