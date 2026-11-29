import { create, mount } from "@rbxts/vide";
import { Players } from "@rbxts/services";
import { Clicks } from "client/ui/screens/Clicks";
import { Hud } from "client/ui/screens/Hud";
import { RebirthPanel } from "client/ui/screens/RebirthPanel";
import { StatsPanel } from "client/ui/screens/StatsPanel";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { createUiScale } from "client/ui/utils/UiScale";

export function App() {
	PlayerDataStore.init();

	return create("ScreenGui")({
		Name: "App",
		ResetOnSpawn: false,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		IgnoreGuiInset: true,
		[0]: createUiScale({ mode: "contain" }),
		[1]: Clicks(),
		[2]: Hud(),
		[3]: RebirthPanel(),
		[4]: StatsPanel(),
	});
}

export function mountApp(): () => void {
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;

	const existing = playerGui.FindFirstChild("App");
	if (existing) {
		existing.Destroy();
	}

	return mount(App, playerGui);
}