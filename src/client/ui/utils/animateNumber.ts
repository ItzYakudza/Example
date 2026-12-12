import { TweenService } from "@rbxts/services";

/** Speed factor used to scale the duration for large and small number changes. */
const DEFAULT_OMEGA = 9;
const MIN_DURATION = 0.08;
const MAX_DURATION = 0.45;

export interface NumberCounter {
    /** Set a new target. instant=true skips the animation. */
    set(target: number, instant?: boolean): void;
    /** Current displayed value before rounding. */
    get(): number;
    /** Stop the active tween and release resources. */
    destroy(): void;
}

/**
 * TweenService-backed counter.
 * When the target changes, the active tween is retargeted from its current value,
 * so frequent click updates don't snap the displayed number back to the old value.
 */
export function createCounter(
    initial: number,
    onUpdate: (value: number) => void,
    omega: number = DEFAULT_OMEGA,
): NumberCounter {
    const driver = new Instance("NumberValue");
    driver.Value = initial;

    let value = initial;
    let target = initial;
    let lastShown = initial;
    let activeTween: Tween | undefined;
    let destroyed = false;

    const show = () => {
        value = driver.Value;
        const rounded = math.floor(value + 0.5);
        if (rounded !== lastShown) {
            lastShown = rounded;
            onUpdate(rounded);
        }
    };

    const changed = driver.GetPropertyChangedSignal("Value").Connect(show);

    const stop = () => {
        activeTween?.Cancel();
        activeTween = undefined;
    };

    const set = (newTarget: number, instant?: boolean) => {
        if (destroyed) return;
        target = newTarget;
        stop();

        if (instant === true || value === target) {
            driver.Value = target;
            value = target;
            lastShown = math.floor(value + 0.5) - 1;
            show();
            return;
        }

        const distance = math.abs(target - value);
        const duration = math.clamp(math.log(1 + distance) / math.max(omega, 1), MIN_DURATION, MAX_DURATION);
        activeTween = TweenService.Create(
            driver,
            new TweenInfo(duration, Enum.EasingStyle.Quart, Enum.EasingDirection.Out),
            { Value: target },
        );
        activeTween.Play();
    };

    return {
        set(target: number, instant?: boolean) {
            set(target, instant);
        },
        get() {
            return value;
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            stop();
            changed.Disconnect();
            driver.Destroy();
        },
    };
}
