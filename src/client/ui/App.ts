import { create, effect, mount } from "@rbxts/vide";
import { Players } from "@rbxts/services";
import { Clicks } from "client/ui/screens/Clicks";
import { EffectsLayer } from "client/ui/effects/Effects";
import { connectFeedback } from "client/ui/effects/FeedbackEffects";
import { CodesPanel } from "client/ui/screens/CodesPanel";
import { EventBanner } from "client/ui/screens/EventBanner";
import { Hud } from "client/ui/screens/Hud";
import { RebirthPanel } from "client/ui/screens/RebirthPanel";
import { DailyPanel } from "client/ui/screens/DailyPanel";
import { SpinPanel } from "client/ui/screens/SpinPanel";
import { StatsPanel } from "client/ui/screens/StatsPanel";
import { TopBar } from "client/ui/screens/TopBar";
import { UpgradesPanel } from "client/ui/screens/UpgradesPanel";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { createUiScale } from "client/ui/utils/UiScale";
import { ResetDataPanel } from "./screens/ResetDataPanel";
import { PetsPanel } from "client/ui/screens/PetsPanel";
import { UiStore } from "client/ui/stores/UiStore";

export function App() {
	PlayerDataStore.init();
	PlayerStateStore.init();
	connectFeedback();

	const upgradesOpen = UiStore.isOpen("upgrades");
	const clicks = Clicks();
	const topBar = TopBar();
	const hud = Hud();
	const rebirthPanel = RebirthPanel();
	const statsPanel = StatsPanel();
	const upgradesPanel = UpgradesPanel();
	const codesPanel = CodesPanel();
	const effectsLayer = EffectsLayer();
	const eventBanner = EventBanner();
	const spinPanel = SpinPanel();
	const dailyPanel = DailyPanel();
	const resetDataPanel = ResetDataPanel();
	const petsPanel = PetsPanel();

	effect(() => {
		const hide = upgradesOpen();
		for (const layer of [clicks, hud, rebirthPanel, statsPanel, codesPanel, effectsLayer, eventBanner, spinPanel, dailyPanel, resetDataPanel, petsPanel]) {
			(layer as GuiObject).Visible = !hide;
		}
	});

	return create("ScreenGui")({
		Name: "App",
		ResetOnSpawn: false,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		IgnoreGuiInset: true,
		[0]: createUiScale({ mode: "contain" }),
		[1]: clicks,
		[2]: topBar,
		[5]: hud,
		[3]: rebirthPanel,
		[4]: statsPanel,
		[6]: upgradesPanel,
		[8]: codesPanel,
		[9]: effectsLayer,
		[10]: eventBanner,
		[11]: spinPanel,
		[12]: dailyPanel,
		[14]: resetDataPanel,
		[15]: petsPanel,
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
