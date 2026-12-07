import { create, mount } from "@rbxts/vide";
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
	const hideDuringUpgradeTree = (name: string, child: Instance) =>
		create("Frame")({
			Name: name,
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Visible: () => !upgradesOpen(),
			[0]: child,
		});

	const clicks = hideDuringUpgradeTree("ClicksLayer", Clicks());
	const topBar = TopBar();
	const hud = hideDuringUpgradeTree("HudLayer", Hud());
	const rebirthPanel = hideDuringUpgradeTree("RebirthPanelLayer", RebirthPanel());
	const statsPanel = hideDuringUpgradeTree("StatsPanelLayer", StatsPanel());
	const upgradesPanel = UpgradesPanel();
	const codesPanel = hideDuringUpgradeTree("CodesPanelLayer", CodesPanel());
	const effectsLayer = hideDuringUpgradeTree("EffectsLayerWrapper", EffectsLayer());
	const eventBanner = hideDuringUpgradeTree("EventBannerLayer", EventBanner());
	const spinPanel = hideDuringUpgradeTree("SpinPanelLayer", SpinPanel());
	const dailyPanel = hideDuringUpgradeTree("DailyPanelLayer", DailyPanel());
	const resetDataPanel = hideDuringUpgradeTree("ResetDataPanelLayer", ResetDataPanel());
	const petsPanel = hideDuringUpgradeTree("PetsPanelLayer", PetsPanel());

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
