import { TweenService } from "@rbxts/services";
import { cleanup, source } from "@rbxts/vide";

/**
 * Smooth breathing value driven by a repeating TweenService phase tween.
 * The phase is mapped to a sine wave, preserving the original 1 ± amplitude range.
 */
export function usePulse(speed: number, amplitude: number): () => number {
    const value = source(1);
    const phase = new Instance("NumberValue");
    phase.Value = 0;

    const changed = phase.GetPropertyChangedSignal("Value").Connect(() => {
        value(1 + math.sin(phase.Value) * amplitude);
    });

    const duration = (2 * math.pi) / math.max(speed, 0.001);
    const pulseTween = TweenService.Create(
        phase,
        new TweenInfo(duration, Enum.EasingStyle.Linear, Enum.EasingDirection.InOut, -1),
        { Value: 2 * math.pi },
    );
    pulseTween.Play();

    cleanup(() => {
        pulseTween.Cancel();
        changed.Disconnect();
        phase.Destroy();
    });

    return value;
}
