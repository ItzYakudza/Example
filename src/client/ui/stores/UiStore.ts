import { source } from "@rbxts/vide";

export type PanelId = "rebirth" | "stats" | "upgrades" | "achievements" | "codes" | "spin" | "daily" | "resetdata";

/** Какое окно открыто (одновременно только одно). */
const active = source<PanelId | undefined>(undefined);

export const UiStore = {
	active,
	isOpen(id: PanelId): () => boolean {
		return () => active() === id;
	},
	toggle(id: PanelId) {
		active(active() === id ? undefined : id);
	},
	close() {
		active(undefined);
	},
};
