import { cleanup, create, source } from "@rbxts/vide";
import { Players, RunService, Workspace } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { TUTORIAL_STEPS } from "shared/config/Tutorial";

const MASK = Color3.fromRGB(5, 7, 16);

export function TutorialOverlay() {
 const completed = PlayerDataStore.get<boolean>(["TutorialCompleted"]);
 const rebirthOpen = UiStore.isOpen("rebirth");
 const upgradeOpen = UiStore.isOpen("upgrades");
 const visible = source(false);
 const dismissed = source(false);
 const title = source("");
 const tip = source("");
 const x = source(0);
 const y = source(0);
 const width = source(0);
 const height = source(0);
 const screenWidth = source(0);
 const screenHeight = source(0);
 const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui");

 const update = RunService.RenderStepped.Connect(() => {
  const data = PlayerDataController.getData();
  if (!data || completed() === true || dismissed() || data.TutorialCompleted === true) {
   visible(false);
   return;
  }

  let stepIndex = -1;
  for (let i = 0; i < TUTORIAL_STEPS.size(); i++) {
   if (!TUTORIAL_STEPS[i].CompleteWhen(data, { RebirthPanelOpen: rebirthOpen(), UpgradeTreeOpen: upgradeOpen() })) {
    stepIndex = i;
    break;
   }
  }

  if (stepIndex < 0) {
   dismissed(true);
   visible(false);
   Network.fireServer("CompleteTutorial");
   return;
  }

  const step = TUTORIAL_STEPS[stepIndex];
  if (step.ClosePanel && UiStore.active() === step.ClosePanel) {
   UiStore.close();
   visible(false);
   return;
  }
  const app = playerGui.FindFirstChild("App");
  const target = app?.FindFirstChild(step.Target, true);
  if (!target || !target.IsA("GuiObject") || !target.Visible || target.AbsoluteSize.X <= 0 || target.AbsoluteSize.Y <= 0) {
   visible(false);
   return;
  }

  const viewport = Workspace.CurrentCamera?.ViewportSize ?? new Vector2(1920, 1080);
  const margin = 10;
  const px = math.max(0, target.AbsolutePosition.X - margin);
  const py = math.max(0, target.AbsolutePosition.Y - margin);
  const pw = math.min(viewport.X - px, target.AbsoluteSize.X + margin * 2);
  const ph = math.min(viewport.Y - py, target.AbsoluteSize.Y + margin * 2);
  x(px); y(py); width(pw); height(ph);
  screenWidth(viewport.X); screenHeight(viewport.Y);
  title(step.Title);
  tip(step.Tip);
  visible(true);
 });
 cleanup(update);

 const mask = (name: string, position: () => UDim2, size: () => UDim2) =>
  create("Frame")({
   Name: name, Position: position, Size: size, BackgroundColor3: MASK,
   BackgroundTransparency: 0.28, BorderSizePixel: 0, Active: false, ZIndex: 200,
  });

 const top = mask("TutorialDimTop", () => UDim2.fromOffset(0, 0), () => UDim2.fromOffset(screenWidth(), y()));
 const bottom = mask("TutorialDimBottom", () => UDim2.fromOffset(0, y() + height()), () => UDim2.fromOffset(screenWidth(), math.max(0, screenHeight() - y() - height())));
 const left = mask("TutorialDimLeft", () => UDim2.fromOffset(0, y()), () => UDim2.fromOffset(x(), height()));
 const right = mask("TutorialDimRight", () => UDim2.fromOffset(x() + width(), y()), () => UDim2.fromOffset(math.max(0, screenWidth() - x() - width()), height()));

 return create("Frame")({
  Name: "TutorialOverlay", Size: UDim2.fromScale(1, 1), BackgroundTransparency: 1,
  Visible: visible, ZIndex: 200,
  [0]: top, [1]: bottom, [2]: left, [3]: right,
  [4]: create("Frame")({
   Name: "TutorialTargetHighlight", Position: () => UDim2.fromOffset(x(), y()),
   Size: () => UDim2.fromOffset(width(), height()), BackgroundTransparency: 1,
   BorderSizePixel: 0, Active: false, ZIndex: 201,
   [0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
   [1]: create("UIStroke")({ Color: Color3.fromRGB(255, 220, 95), Thickness: 4 }),
  }),
  [5]: create("Frame")({
   Name: "TutorialTip", Size: UDim2.fromOffset(540, 142),
   Position: new UDim2(0.5, 0, 0, 76), AnchorPoint: new Vector2(0.5, 0),
   BackgroundColor3: Color3.fromRGB(28, 31, 57), BorderSizePixel: 0, ZIndex: 202,
   [0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
   [1]: create("UIStroke")({ Color: Color3.fromRGB(255, 210, 90), Thickness: 3 }),
   [2]: create("TextLabel")({
    Name: "TipTitle", Size: new UDim2(1, -30, 0, 34), Position: UDim2.fromOffset(16, 10),
    BackgroundTransparency: 1, Text: title, TextColor3: Color3.fromRGB(255, 220, 110),
    TextSize: 24, Font: Enum.Font.GothamBlack, TextXAlignment: Enum.TextXAlignment.Left, ZIndex: 203,
   }),
   [3]: create("TextLabel")({
    Name: "TipText", Size: new UDim2(1, -32, 0, 58), Position: UDim2.fromOffset(16, 48),
    BackgroundTransparency: 1, Text: tip, TextColor3: Color3.fromRGB(245, 246, 255),
    TextSize: 17, Font: Enum.Font.GothamMedium, TextWrapped: true,
    TextXAlignment: Enum.TextXAlignment.Left, TextYAlignment: Enum.TextYAlignment.Top, ZIndex: 203,
   }),
   [4]: create("TextButton")({
    Name: "SkipTutorial", Size: UDim2.fromOffset(88, 28), Position: new UDim2(1, -14, 1, -8),
    AnchorPoint: new Vector2(1, 1), BackgroundTransparency: 1, Text: "SKIP",
    TextColor3: Color3.fromRGB(185, 190, 210), TextSize: 14, Font: Enum.Font.GothamBold,
    ZIndex: 204, AutoButtonColor: false,
    Activated: () => { dismissed(true); Network.fireServer("CompleteTutorial"); visible(false); },
   }),
  }),
 });
}
