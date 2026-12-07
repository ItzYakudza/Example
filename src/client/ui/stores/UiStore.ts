import { source } from "@rbxts/vide";

export type PanelId = "rebirth" | "stats" | "upgrades" | "codes" | "spin" | "daily" | "resetdata" | "pets";

const active = source<PanelId | undefined>(undefined);
const instantClosing = source<PanelId | undefined>(undefined);

export const UiStore = {
    active,
    isOpen: (id: PanelId) => () => active() === id,
    isInstantClosing: (id: PanelId) => () => instantClosing() === id,
    toggle: (id: PanelId) => {
        if (active() === id) {
            instantClosing(undefined);
            active(undefined);
            return;
        }
        instantClosing(active());
        active(id);
    },
    open: (id: PanelId) => {
        if (active() !== id) instantClosing(active());
        active(id);
    },
    close: () => {
        instantClosing(undefined);
        active(undefined);
    },
};