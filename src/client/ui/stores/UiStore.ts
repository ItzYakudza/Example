import { source } from "@rbxts/vide";
import { WINDOW_MOTION } from "client/ui/components/WindowMotion";

export type PanelId = "rebirth" | "stats" | "upgrades" | "codes" | "supplies" | "daily" | "pets" | "collection" | "admin" | "settings" | "quests" | "shop";

const active = source<PanelId | undefined>(undefined);
const fullyOpen = source(false);

const instantClosing = {
    rebirth: source(false),
    stats: source(false),
    upgrades: source(false),
    codes: source(false),
    supplies: source(false),
    daily: source(false),
    pets: source(false),
    collection: source(false),
    admin: source(false),
    settings: source(false),
    quests: source(false),
    shop: source(false),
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
    task.delay(getTransitionDuration(), () => {
        if (generation === transitionGeneration) {
            transitionLocked = false;
            transitioning(false);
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
        if (transitionLocked) {
            return false;
        }
        if (active() === id) {
            const generation = lockTransition();
            instantClosing[id](false);
            active(undefined);
            finishFullClose(generation);
            return true;
        }
        lockTransition();
        const previous = active();
        if (previous) {
            instantClosing[previous](true);
        }
        instantClosing[id](false);
        fullyOpen(isFully);
        active(id);
        return true;
    },
    open: (id: PanelId, isFully = false) => {
        if (active() === id) {
            fullyOpen(isFully);
            return true;
        }
        if (transitionLocked) {
            return false;
        }
        lockTransition();
        const previous = active();
        if (previous) {
            instantClosing[previous](true);
        }
        instantClosing[id](false);
        fullyOpen(isFully);
        active(id);
        return true;
    },
    close: (id?: PanelId, force = false) => {
        const current = active();
        if (!current || (id !== undefined && current !== id)) return;
        if (transitionLocked && !force) return;
        const generation = lockTransition();
        instantClosing[current](false);
        active(undefined);
        finishFullClose(generation);
    },
};
