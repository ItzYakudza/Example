import { create, mount } from "@rbxts/vide";
import { Players } from "@rbxts/services";
import { Clicks } from "client/ui/screens/Clicks";
import { EffectsLayer } from "client/ui/effects/Effects";
import { connectFeedback } from "client/ui/effects/FeedbackEffects";
import { CodesPanel } from "client/ui/screens/CodesPanel";
import { Hud } from "client/ui/screens/Hud";
import { RebirthPanel } from "client/ui/screens/RebirthPanel";
import { DailyPanel } from "client/ui/screens/DailyPanel";
import { SpinPanel } from "client/ui/screens/SpinPanel";
import { StatsPanel } from "client/ui/screens/StatsPanel";
import { Currencies } from "client/ui/screens/Currencies";
import { UpgradesPanel } from "client/ui/screens/UpgradesPanel";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { createUiScale } from "client/ui/utils/UiScale";
import { AdminPanel } from "client/ui/screens/AdminPanel";
import { PetsPanel } from "client/ui/screens/PetsPanel";
import { ShopPanel } from "client/ui/screens/ShopPanel";
import { SettingsPanel } from "client/ui/screens/SettingsPanel";
import { QuestsPanel } from "client/ui/screens/QuestsPanel";
import { AnnouncementOverlay } from "client/ui/screens/AnnouncementOverlay";
import { UiStore } from "client/ui/stores/UiStore";
import { TutorialOverlay } from "client/ui/screens/TutorialOverlay";
import { Theme } from "client/ui/theme/Theme";
import { EggWorldBillboard, EggHatchWindow, EggHatchOops } from "client/ui/screens/EggBillboard";
import { PetHatchController } from "client/controllers/pets/PetHatchController";

export function App() {
	PlayerDataStore.init();
	PlayerStateStore.init();
	connectFeedback();

	const eggProps = PetHatchController.createUiProps();
	const eggBillboard = EggWorldBillboard(eggProps);
	const eggHatchWindow = EggHatchWindow(eggProps);
	const eggOopsWindow = EggHatchOops(eggProps);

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

	const clicks = hideOutsideWindows("ClicksLayer", Clicks(), Theme.layers.gameplay);
	const currencies = hideOutsideWindows("CurrenciesLayer", Currencies(), Theme.layers.hud);
	const hud = hideOutsideWindows("HudLayer", Hud(), Theme.layers.hud);
	const rebirthPanel = hideDuringUpgradeTree("RebirthPanelLayer", RebirthPanel(), Theme.layers.window);
	const statsPanel = hideDuringUpgradeTree("StatsPanelLayer", StatsPanel(), Theme.layers.window);
	const upgradesPanel = UpgradesPanel();
	const codesPanel = hideDuringUpgradeTree("CodesPanelLayer", CodesPanel(), Theme.layers.window);
	const effectsLayer = hideOutsideWindows("EffectsLayerWrapper", EffectsLayer(), Theme.layers.effectsWrapper);
	const spinPanel = hideDuringUpgradeTree("SpinPanelLayer", SpinPanel(), Theme.layers.window);
	const dailyPanel = hideDuringUpgradeTree("DailyPanelLayer", DailyPanel(), Theme.layers.window);
	const adminPanel = hideDuringUpgradeTree("AdminPanelLayer", AdminPanel(), Theme.layers.window);
	const petsPanel = hideDuringUpgradeTree("PetsPanelLayer", PetsPanel(), Theme.layers.window);
	const shopPanel = hideDuringUpgradeTree("ShopPanelLayer", ShopPanel(), Theme.layers.window);
	const settingsPanel = hideDuringUpgradeTree("SettingsPanelLayer", SettingsPanel(), Theme.layers.window);
	const questsPanel = hideDuringUpgradeTree("QuestsPanelLayer", QuestsPanel(), Theme.layers.window);
	const announcementOverlay = hideOutsideWindows("AnnouncementOverlayLayer", AnnouncementOverlay(), Theme.layers.overlays);
	const tutorialOverlay = hideOutsideWindows("TutorialOverlayLayer", TutorialOverlay(), Theme.layers.overlays);
	const eggHatchPanel = hideDuringUpgradeTree("EggHatchPanelLayer", eggHatchWindow, Theme.layers.window);
	const eggOopsPanel = hideDuringUpgradeTree("EggOopsPanelLayer", eggOopsWindow, Theme.layers.window);

	return create("ScreenGui")({
		Name: "App",
		ResetOnSpawn: false,
		ZIndexBehavior: Enum.ZIndexBehavior.Sibling,
		IgnoreGuiInset: true,
		[0]: createUiScale({ mode: "contain" }),
		[1]: clicks,
		[2]: currencies,
		[5]: hud,
		[3]: rebirthPanel,
		[4]: statsPanel,
		[6]: upgradesPanel,
		[8]: codesPanel,
		[9]: effectsLayer,
		[11]: spinPanel,
		[12]: dailyPanel,
		[14]: adminPanel,
		[15]: petsPanel,
		[16]: shopPanel,
		[17]: announcementOverlay,
		[18]: tutorialOverlay,
		[19]: eggBillboard,
		[20]: eggHatchPanel,
		[21]: eggOopsPanel,
		[22]: settingsPanel,
		[23]: questsPanel,
	});
}

export function mountApp(): () => void {
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;

	playerGui.FindFirstChild("EggInteractionUI")?.Destroy();

	const existing = playerGui.FindFirstChild("App");
	if (existing) {
		existing.Destroy();
	}

	return mount(App, playerGui);
}
