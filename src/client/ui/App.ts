import { create, effect, mount } from "@rbxts/vide";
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
import { TopBar } from "client/ui/screens/TopBar";
import { UpgradesPanel } from "client/ui/screens/UpgradesPanel";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { createUiScale } from "client/ui/utils/UiScale";
import { AdminPanel } from "client/ui/screens/AdminPanel";
import { PetsPanel } from "client/ui/screens/PetsPanel";
import { ShopPanel } from "client/ui/screens/ShopPanel";
import { AnnouncementOverlay } from "client/ui/screens/AnnouncementOverlay";
import { FeatureId } from "shared/data/PlayerData";
import { UiStore } from "client/ui/stores/UiStore";

export function App() {
	PlayerDataStore.init();
	PlayerStateStore.init();
	connectFeedback();

	const upgradesOpen = UiStore.isOpen("upgrades");
	const unlocks = PlayerDataStore.get<Partial<Record<FeatureId, boolean>>>(["Unlocks"]);
	const hasFeature = (id: FeatureId) => () => unlocks()?.[id] === true;
	effect(() => {
		if (!PlayerDataStore.isReady()) return;
		if (!hasFeature("Click")() && UiStore.active() !== "upgrades") UiStore.open("upgrades");
	});
	const hideDuringUpgradeTree = (name: string, child: Instance, zIndex = 1, feature?: FeatureId) =>
		create("Frame")({
			Name: name,
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Visible: () => !upgradesOpen() && (feature === undefined || hasFeature(feature)()),
			ZIndex: zIndex,
			[0]: child,
		});

	const clicks = hideDuringUpgradeTree("ClicksLayer", Clicks(), 1, "Click");
	const topBar = TopBar();
	const hud = hideDuringUpgradeTree("HudLayer", Hud(), 1, "Click");
	const rebirthPanel = hideDuringUpgradeTree("RebirthPanelLayer", RebirthPanel(), 110, "Rebirth");
	const statsPanel = hideDuringUpgradeTree("StatsPanelLayer", StatsPanel(), 110, "Stats");
	const upgradesPanel = UpgradesPanel();
	const codesPanel = hideDuringUpgradeTree("CodesPanelLayer", CodesPanel(), 110, "Codes");
	const effectsLayer = hideDuringUpgradeTree("EffectsLayerWrapper", EffectsLayer(), 1, "Click");
	const spinPanel = hideDuringUpgradeTree("SpinPanelLayer", SpinPanel(), 110, "Spin");
	const dailyPanel = hideDuringUpgradeTree("DailyPanelLayer", DailyPanel(), 110, "Daily");
	const adminPanel = hideDuringUpgradeTree("AdminPanelLayer", AdminPanel(), 110);
	const petsPanel = hideDuringUpgradeTree("PetsPanelLayer", PetsPanel(), 110, "Pets");
	const shopPanel = hideDuringUpgradeTree("ShopPanelLayer", ShopPanel(), 110, "Shop");
	const announcementOverlay = hideDuringUpgradeTree("AnnouncementOverlayLayer", AnnouncementOverlay(), 120, "Click");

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
		[11]: spinPanel,
		[12]: dailyPanel,
		[14]: adminPanel,
		[15]: petsPanel,
		[16]: shopPanel,
		[17]: announcementOverlay,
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
