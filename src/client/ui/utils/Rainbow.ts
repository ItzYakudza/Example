import { TweenService } from "@rbxts/services";
import { Theme } from "client/ui/theme/Theme";

interface RainbowEffect {
	gradient: UIGradient;
	tween: Tween;
	connection: RBXScriptConnection;
}

const effects = new Map<Instance, RainbowEffect>();

/**
 * Applies the shared Theme rainbow gradient to text, a UIStroke, or a GuiObject.
 * Speed is measured in full left-to-right sweeps per second.
 */
export const Rainbow = {
	Apply(target: TextLabel | UIStroke | GuiObject, speed = 0.35): () => void {
		this.Stop(target);

		const gradient = new Instance("UIGradient");
		gradient.Name = "RainbowGradient";
		gradient.Color = Theme.gradients.rainbow;
		gradient.Rotation = 0;
		gradient.Offset = new Vector2(-1, 0);
		gradient.Parent = target;

		const tween = TweenService.Create(
			gradient,
			new TweenInfo(1 / math.max(speed, 0.01), Enum.EasingStyle.Linear, Enum.EasingDirection.InOut, -1, false),
			{ Offset: new Vector2(1, 0) },
		);

		const connection = target.Destroying.Connect(() => this.Stop(target));
		effects.set(target, { gradient, tween, connection });
		tween.Play();

		return () => this.Stop(target);
	},

	Stop(target: Instance): void {
		const effect = effects.get(target);
		if (!effect) return;

		effects.delete(target);
		effect.connection.Disconnect();
		effect.tween.Cancel();
		effect.gradient.Destroy();
	},

	StopAll(): void {
		for (const [target] of effects) this.Stop(target);
	},
};
