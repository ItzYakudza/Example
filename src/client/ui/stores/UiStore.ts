import { source } from "@rbxts/vide";

export type PanelId = "rebirth" | "stats" | "upgrades" | "achievements" | "codes" | "spin" | "daily" | "resetdata" | "pets";

const active = source<PanelId | undefined>(undefined);

export const UiStore = {
    active,
    isOpen: (id: PanelId) => () => active() === id,
    toggle: (id: PanelId) => {
        active(active() === id ? undefined : id);
    },
    open: (id: PanelId) => {
        active(id);
    },
    close: () => {
        active(undefined);
    },
};