import { source } from "@rbxts/vide";

export type PanelId = "rebirth" | "stats" | "upgrades" | "codes" | "spin" | "daily" | "resetdata" | "pets" | "shop" | "admin";

const active = source<PanelId | undefined>(undefined);

// Keep a separate close signal for each panel so rapid A -> B -> C switches
// cannot overwrite A's instant-close request before its Window reacts.
const instantClosing = {
    rebirth: source(false),
    stats: source(false),
    upgrades: source(false),
    codes: source(false),
    spin: source(false),
    daily: source(false),
    resetdata: source(false),
    pets: source(false),
    shop: source(false),
    admin: source(false),
};

export const UiStore = {
    active,
    isOpen: (id: PanelId) => () => active() === id,
    isInstantClosing: (id: PanelId) => () => instantClosing[id](),
    toggle: (id: PanelId) => {
        if (active() === id) {
            instantClosing[id](false);
            active(undefined);
            return;
        }

        const previous = active();
        if (previous) instantClosing[previous](true);
        instantClosing[id](false);
        active(id);
    },
    open: (id: PanelId) => {
        const previous = active();
        if (previous && previous !== id) instantClosing[previous](true);
        instantClosing[id](false);
        active(id);
    },
    close: () => {
        const current = active();
        if (current) instantClosing[current](false);
        active(undefined);
    },
};
