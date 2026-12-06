import { cleanup, create, mount } from "@rbxts/vide";
import { Players } from "@rbxts/services";
import { OverlayController } from "client/controllers/OverlayController";
import { Clicks } from "client/ui/screens/Clicks";
import { EffectsLayer } from "client/ui/effects/Effects";
import { connectFeedback } from "client/ui/effects/FeedbackEffects";
import { AchievementsPanel } from "client/ui/screens/AchievementsPanel";
import { CodesPanel } from "client/ui/screens/CodesPanel";
import { EventBanner } from "client/ui/screens/EventBanner";
import { Hud } from "client/ui/screens/Hud";
import { RebirthPanel } from "client/ui/screens/RebirthPanel";
import { NotificationLayer } from "client/ui/notifications/Notifications";
import { DailyPanel } from "client/ui/screens/DailyPanel";
import { SpinPanel } from "client/ui/screens/SpinPanel";
import { StatsPanel } from "client/ui/screens/StatsPanel";
import { TopBar } from "client/ui/screens/TopBar";
import { UpgradesPanel } from "client/ui/screens/UpgradesPanel";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { PlayerStateStore } from "client/ui/stores/PlayerStateStore";
import { applyResponsiveLayout, createUiScale } from "client/ui/utils/UiScale";
import { applyTextScaling } from "client/ui/utils/TextScaling";
import { ResetDataPanel } from "./screens/ResetDataPanel";
import { PetsPanel } from "client/ui/screens/PetsPanel";

function OverlayTest() {
	const button = create("TextButton")({
		Name: "OverlayTestButton",
		ZIndex: 80,
		Size: UDim2.fromScale(1, 1),
		BackgroundColor3: Color3.fromRGB(55, 75, 125),
		BorderSizePixel: 0,
		AutoButtonColor: false,
		Text: "HOVER TO TEST",
		TextColor3: Color3.fromRGB(255, 255, 255),
		TextSize: 14,
		Font: Enum.Font.GothamBold,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 9) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(125, 155, 235), Thickness: 2 }),
	});

	const overlay = OverlayController.Bind(button, (ui) => {
		ui.AddBlock("Title", "VIDE OVERLAY");
		ui.AddBlock("Description", "This overlay is generated entirely in TypeScript.");
		ui.AddBlock("Div");
		ui.AddBlock("Details", "Hover tracking, dynamic blocks and positioning are active.", {
			textSize: 14,
			textColor: Color3.fromRGB(205, 215, 245),
		});
	});
	cleanup(() => overlay.Destroy());

	return create("Frame")({
		Name: "OverlayTest",
		Size: UDim2.fromOffset(180, 42),
		Position: new UDim2(0, 18, 1, -60),
		BackgroundTransparency: 1,
		ZIndex: 80,
		[0]: button,
	});
}

export function App() {
	PlayerDataStore.init();
	PlayerStateStore.init();
	connectFeedback();

	const gui = create("ScreenGui")({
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
		[15]: PetsPanel(),
		[16]: OverlayTest(),
	});

	applyResponsiveLayout(gui);
	applyTextScaling(gui);
	return gui;
}

export function mountApp(): () => void {
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;

	const existing = playerGui.FindFirstChild("App");
	if (existing) {
		existing.Destroy();
	}

	return mount(App, playerGui);
}
