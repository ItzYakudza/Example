import { source } from "@rbxts/vide";
import { WINDOW_MOTION } from "client/ui/components/WindowMotion";

export type PanelId = "rebirth" | "stats" | "upgrades" | "codes" | "spin" | "daily" | "pets" | "shop" | "admin" | "egg";

const active = source<PanelId | undefined>(undefined);
const fullyOpen = source(false);

const instantClosing = {
    rebirth: source(false),
    stats: source(false),
    upgrades: source(false),
    codes: source(false),
    spin: source(false),
    daily: source(false),
    pets: source(false),
    shop: source(false),
    admin: source(false),
    egg: source(false),
};

const transitioning = source(false);
let transitionLocked = false;
let transitionGeneration = 0;

function getTransitionDuration() {
    return math.max(
        WINDOW_MOTION.openDuration + WINDOW_MOTION.bounceSettleDuration,
        WINDOW_MOTION.cameraDuration,
    );
}

function lockTransition(): number {
    transitionLocked = true;
    transitioning(true);
    const generation = ++transitionGeneration;
    print("[UI][UiStore] transition locked", "generation=", generation, "active=", active(), "duration=", getTransitionDuration());
    task.delay(getTransitionDuration(), () => {
        if (generation === transitionGeneration) {
            transitionLocked = false;
            transitioning(false);
            print("[UI][UiStore] transition unlocked", "generation=", generation, "active=", active());
        }
    });
    return generation;
}

function finishFullClose(generation: number) {
    task.delay(getTransitionDuration(), () => {
        if (generation === transitionGeneration && active() === undefined) fullyOpen(false);
    });
}

export const UiStore = {
    active,
    isOpen: (id: PanelId) => () => active() === id,
    isFullyOpen: () => fullyOpen(),
    isTransitioning: () => transitioning(),
    setFullyOpen: (value: boolean) => fullyOpen(value),
    isInstantClosing: (id: PanelId) => () => instantClosing[id](),
    toggle: (id: PanelId, isFully = false) => {
        print("[UI][UiStore] toggle", "target=", id, "active=", active(), "locked=", transitionLocked);
        if (transitionLocked) {
            print("[UI][UiStore] toggle ignored: transition locked", "target=", id);
            return false;
        }
        if (active() === id) {
            const generation = lockTransition();
            instantClosing[id](false);
            active(undefined);
            print("[UI][UiStore] closed", "panel=", id, "generation=", generation);
            finishFullClose(generation);
            return true;
        }
        lockTransition();
        const previous = active();
        if (previous) {
            instantClosing[previous](true);
            print("[UI][UiStore] instant closing previous", "panel=", previous);
        }
        instantClosing[id](false);
        fullyOpen(isFully);
        active(id);
        print("[UI][UiStore] switched", "from=", previous, "to=", id, "generation=", transitionGeneration);
        return true;
    },
    open: (id: PanelId, isFully = false) => {
        print("[UI][UiStore] open", "target=", id, "active=", active(), "locked=", transitionLocked);
        if (active() === id) {
            fullyOpen(isFully);
            return true;
        }
        if (transitionLocked) {
            print("[UI][UiStore] open ignored: transition locked", "target=", id);
            return false;
        }
        lockTransition();
        const previous = active();
        if (previous) {
            instantClosing[previous](true);
            print("[UI][UiStore] instant closing previous", "panel=", previous);
        }
        instantClosing[id](false);
        fullyOpen(isFully);
        active(id);
        print("[UI][UiStore] switched", "from=", previous, "to=", id, "generation=", transitionGeneration);
        return true;
    },
    close: (id?: PanelId, force = false) => {
        const current = active();
        print("[UI][UiStore] close", "requested=", id, "active=", current, "force=", force, "locked=", transitionLocked);
        if (!current || (id !== undefined && current !== id)) return;
        if (transitionLocked && !force) return;
        const generation = lockTransition();
        instantClosing[current](false);
        active(undefined);
        print("[UI][UiStore] closed", "panel=", current, "generation=", generation);
        finishFullClose(generation);
    },
};
