import { create, mount } from "@rbxts/vide";
import { Players } from "@rbxts/services";
import { Clicks } from "client/ui/screens/Clicks";
import { EffectsLayer } from "client/ui/effects/Effects";
import { connectFeedback } from "client/ui/effects/FeedbackEffects";
import { AchievementsPanel } from "client/ui/screens/AchievementsPanel";
import { CodesPanel } from "client/ui/screens/CodesPanel";
import { EventBanner } from "client/ui/screens/EventBanner";
import { Hud } from "client/ui/screens/Hud";
import { RebirthPanel } from "client/ui/screens/RebirthPanel";
import { ModalLayer } from "client/ui/modals/ModalLayer";
import { NotificationLayer } from "client/ui/notifications/Notifications";
import { DailyPanel } from "client/ui/screens/DailyPanel";
import { SpinPanel } from "client/ui/screens/SpinPanel";
import { StatsPanel } from "client/ui/screens/StatsPanel";
import { TopBar } from "client/ui/screens/TopBar";
import { UpgradesPanel } from "client/ui/screens/UpgradesPanel";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { createUiScale } from "client/ui/utils/UiScale";
import { ResetDataPanel } from "./screens/ResetDataPanel";

export function App() {
	PlayerDataStore.init();
	PlayerStateStore.init();
	connectFeedback();

	return create("ScreenGui")({
		Name: "App",
		ResetOnSpawn: false,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		IgnoreGuiInset: true,
		[0]: createUiScale({ mode: "contain" }),
		[1]: Clicks(),
		[2]: TopBar(),
		[5]: Hud(),
		[3]: RebirthPanel(),
		[4]: StatsPanel(),
		[6]: UpgradesPanel(),
		[7]: AchievementsPanel(),
		[8]: CodesPanel(),
		[9]: EffectsLayer(),
		[10]: EventBanner(),
		[11]: SpinPanel(),
		[12]: DailyPanel(),
		[13]: NotificationLayer(),
		[14]: ResetDataPanel(),
		[15]: ModalLayer(),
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
