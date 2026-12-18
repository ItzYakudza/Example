import { create, mount } from "@rbxts/vide";
import { Players } from "@rbxts/services";
import { ArenaHud, ArenaNotice } from "client/ui/screens/ArenaHud";
import { CollectionPanel, SuppliesPanel } from "client/ui/screens/ArenaPanels";
import { EffectsLayer } from "client/ui/effects/Effects";
import { connectFeedback } from "client/ui/effects/FeedbackEffects";
import { CodesPanel } from "client/ui/screens/CodesPanel";
import { Hud } from "client/ui/screens/Hud";
import { RebirthPanel } from "client/ui/screens/RebirthPanel";
import { DailyPanel } from "client/ui/screens/DailyPanel";
import { StatsPanel } from "client/ui/screens/StatsPanel";
import { Currencies } from "client/ui/screens/Currencies";
import { UpgradesPanel } from "client/ui/screens/UpgradesPanel";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { createUiScale } from "client/ui/utils/UiScale";
import { AdminPanel } from "client/ui/screens/AdminPanel";
import { PetsPanel } from "client/ui/screens/PetsPanel";
import { SettingsPanel } from "client/ui/screens/SettingsPanel";
import { QuestsPanel } from "client/ui/screens/QuestsPanel";
import { AnnouncementOverlay } from "client/ui/screens/AnnouncementOverlay";
import { UiStore } from "client/ui/stores/UiStore";
import { TutorialOverlay } from "client/ui/screens/TutorialOverlay";
import { Theme } from "client/ui/theme/Theme";

export function App() {
	PlayerDataStore.init();
	PlayerStateStore.init();
	connectFeedback();

	const upgradesOpen = UiStore.isOpen("upgrades");
	const fullyOpen = UiStore.isFullyOpen;
	const hideOutsideWindows = (name: string, child: Instance, zIndex = 1) =>
		create("Frame")({
			Name: name,
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Visible: () => !upgradesOpen() && !fullyOpen(),
			ZIndex: zIndex,
			[0]: child,
		});
	const hideDuringUpgradeTree = (name: string, child: Instance, zIndex = 1) =>
		create("Frame")({
			Name: name,
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Visible: () => !upgradesOpen(),
			ZIndex: zIndex,
			[0]: child,
		});

	const arena = hideOutsideWindows("ArenaLayer", ArenaHud(), Theme.layers.gameplay);
	const currencies = hideOutsideWindows("CurrenciesLayer", Currencies(), Theme.layers.hud);
	const hud = hideOutsideWindows("HudLayer", Hud(), Theme.layers.hud);
	const rebirthPanel = hideDuringUpgradeTree("RebirthPanelLayer", RebirthPanel(), Theme.layers.window);
	const statsPanel = hideDuringUpgradeTree("StatsPanelLayer", StatsPanel(), Theme.layers.window);
	const upgradesPanel = UpgradesPanel();
	const codesPanel = hideDuringUpgradeTree("CodesPanelLayer", CodesPanel(), Theme.layers.window);
	const effectsLayer = hideOutsideWindows("EffectsLayerWrapper", EffectsLayer(), Theme.layers.effectsWrapper);
	const dailyPanel = hideDuringUpgradeTree("DailyPanelLayer", DailyPanel(), Theme.layers.window);
	const adminPanel = hideDuringUpgradeTree("AdminPanelLayer", AdminPanel(), Theme.layers.window);
	const petsPanel = hideDuringUpgradeTree("PetsPanelLayer", PetsPanel(), Theme.layers.window);
	const settingsPanel = hideDuringUpgradeTree("SettingsPanelLayer", SettingsPanel(), Theme.layers.window);
	const questsPanel = hideDuringUpgradeTree("QuestsPanelLayer", QuestsPanel(), Theme.layers.window);
	const announcementOverlay = hideOutsideWindows("AnnouncementOverlayLayer", AnnouncementOverlay(), Theme.layers.overlays);
	const tutorialOverlay = hideOutsideWindows("TutorialOverlayLayer", TutorialOverlay(), Theme.layers.overlays);

	return create("ScreenGui")({
		Name: "App",
		ResetOnSpawn: false,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		IgnoreGuiInset: true,
		[0]: createUiScale({ mode: "contain" }),
		[1]: arena,
		[11]: hideDuringUpgradeTree("CollectionLayer", CollectionPanel(), Theme.layers.window),
		[16]: hideDuringUpgradeTree("SuppliesLayer", SuppliesPanel(), Theme.layers.window),
		[2]: currencies,
		[5]: hud,
		[3]: rebirthPanel,
		[4]: statsPanel,
		[6]: upgradesPanel,
		[8]: codesPanel,
		[9]: effectsLayer,
		[12]: dailyPanel,
		[14]: adminPanel,
		[15]: petsPanel,
		[17]: announcementOverlay,
		[18]: tutorialOverlay,
		[19]: ArenaNotice(),
		[22]: settingsPanel,
		[23]: questsPanel,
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
