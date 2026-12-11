import { cleanup, create, source } from "@rbxts/vide";
import { Players, RunService } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { TUTORIAL_STEPS } from "shared/config/Tutorial";

const MASK = Color3.fromRGB(5, 7, 16);
const TARGET_MARGIN = 10;

function isVisibleInHierarchy(target: GuiObject, root: Instance): boolean {
 let current: Instance | undefined = target;
 while (current && current !== root) {
  if (current.IsA("GuiObject") && !current.Visible) return false;
  current = current.Parent;
 }
 return current === root;
}

function findTarget(root: Instance, name: string): GuiObject | undefined {
 let best: GuiObject | undefined;
 let bestArea = 0;

 for (const instance of root.GetDescendants()) {
  if (instance.Name !== name || !instance.IsA("GuiObject")) continue;
  if (!isVisibleInHierarchy(instance, root)) continue;

  const size = instance.AbsoluteSize;
  if (size.X <= 0 || size.Y <= 0) continue;

  const area = size.X * size.Y;
  if (area > bestArea) {
   best = instance;
   bestArea = area;
  }
 }

 return best;
}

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

 const mask = (name: string, position: () => UDim2, size: () => UDim2) =>
  create("Frame")({
   Name: name,
   Position: position,
   Size: size,
   BackgroundColor3: MASK,
   BackgroundTransparency: 0.28,
   BorderSizePixel: 0,
   Active: false,
   Selectable: false,
   ZIndex: 200,
  });

 const overlay = create("Frame")({
  Name: "TutorialOverlay",
  Size: UDim2.fromScale(1, 1),
  Position: UDim2.fromScale(0, 0),
  BackgroundTransparency: 1,
  BorderSizePixel: 0,
  Active: false,
  Visible: visible,
  ZIndex: 200,
  [0]: mask("TutorialDimTop", () => UDim2.fromOffset(0, 0), () => UDim2.fromOffset(screenWidth(), y())),
  [1]: mask("TutorialDimBottom", () => UDim2.fromOffset(0, y() + height()), () => UDim2.fromOffset(screenWidth(), math.max(0, screenHeight() - y() - height()))),
  [2]: mask("TutorialDimLeft", () => UDim2.fromOffset(0, y()), () => UDim2.fromOffset(x(), height())),
  [3]: mask("TutorialDimRight", () => UDim2.fromOffset(x() + width(), y()), () => UDim2.fromOffset(math.max(0, screenWidth() - x() - width()), height())),
  [4]: create("Frame")({
   Name: "TutorialTargetHighlight",
   Position: () => UDim2.fromOffset(x(), y()),
   Size: () => UDim2.fromOffset(width(), height()),
   BackgroundTransparency: 1,
   BorderSizePixel: 0,
   Active: false,
   ZIndex: 201,
   [0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
   [1]: create("UIStroke")({ Color: Color3.fromRGB(255, 220, 95), Thickness: 4 }),
  }),
  [5]: create("Frame")({
   Name: "TutorialTip",
   Size: UDim2.fromOffset(540, 142),
   Position: new UDim2(0.5, 0, 0, 76),
   AnchorPoint: new Vector2(0.5, 0),
   BackgroundColor3: Color3.fromRGB(28, 31, 57),
   BorderSizePixel: 0,
   ZIndex: 202,
   [0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
   [1]: create("UIStroke")({ Color: Color3.fromRGB(255, 210, 90), Thickness: 3 }),
   [2]: create("TextLabel")({
    Name: "TipTitle",
    Size: new UDim2(1, -30, 0, 34),
    Position: UDim2.fromOffset(16, 10),
    BackgroundTransparency: 1,
    Text: title,
    TextColor3: Color3.fromRGB(255, 220, 110),
    TextSize: 24,
    Font: Enum.Font.GothamBlack,
    TextXAlignment: Enum.TextXAlignment.Left,
    ZIndex: 203,
   }),
   [3]: create("TextLabel")({
    Name: "TipText",
    Size: new UDim2(1, -32, 0, 58),
    Position: UDim2.fromOffset(16, 48),
    BackgroundTransparency: 1,
    Text: tip,
    TextColor3: Color3.fromRGB(245, 246, 255),
    TextSize: 17,
    Font: Enum.Font.GothamMedium,
    TextWrapped: true,
    TextXAlignment: Enum.TextXAlignment.Left,
    TextYAlignment: Enum.TextYAlignment.Top,
    ZIndex: 203,
   }),
   [4]: create("TextButton")({
    Name: "SkipTutorial",
    Size: UDim2.fromOffset(88, 28),
    Position: new UDim2(1, -14, 1, -8),
    AnchorPoint: new Vector2(1, 1),
    BackgroundTransparency: 1,
    Text: "SKIP",
    TextColor3: Color3.fromRGB(185, 190, 210),
    TextSize: 14,
    Font: Enum.Font.GothamBold,
    ZIndex: 204,
    AutoButtonColor: false,
    Activated: () => {
     dismissed(true);
     Network.fireServer("CompleteTutorial");
     visible(false);
    },
   }),
  }),
 });

 const update = RunService.RenderStepped.Connect(() => {
  const data = PlayerDataController.getData();
  if (!data || completed() === true || dismissed() || data.TutorialCompleted === true) {
   visible(false);
   return;
  }

  let stepIndex = -1;
  for (let i = 0; i < TUTORIAL_STEPS.size(); i++) {
   if (!TUTORIAL_STEPS[i].CompleteWhen(data, {
    RebirthPanelOpen: rebirthOpen(),
    UpgradeTreeOpen: upgradeOpen(),
   })) {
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
  if (!app) {
   visible(false);
   return;
  }

  const target = findTarget(app, step.Target);
  if (!target) {
   visible(false);
   return;
  }

  // AbsolutePosition/AbsoluteSize are screen pixels. The tutorial is inside
  // App, whose UIScale scales Offset values, so convert to overlay-local units.
  const scaleInstance = app.FindFirstChildOfClass("UIScale");
  const scale = scaleInstance?.Scale ?? 1;
  const overlayPosition = overlay.AbsolutePosition;
  const overlaySize = overlay.AbsoluteSize;
  if (scale <= 0 || overlaySize.X <= 0 || overlaySize.Y <= 0) {
   visible(false);
   return;
  }

  const targetPosition = target.AbsolutePosition;
  const targetSize = target.AbsoluteSize;
  const rawX = (targetPosition.X - overlayPosition.X) / scale;
  const rawY = (targetPosition.Y - overlayPosition.Y) / scale;
  const rawRight = rawX + targetSize.X / scale;
  const rawBottom = rawY + targetSize.Y / scale;
  const localWidth = overlaySize.X / scale;
  const localHeight = overlaySize.Y / scale;

  const px = math.clamp(rawX - TARGET_MARGIN, 0, localWidth);
  const py = math.clamp(rawY - TARGET_MARGIN, 0, localHeight);
  const right = math.clamp(rawRight + TARGET_MARGIN, px, localWidth);
  const bottom = math.clamp(rawBottom + TARGET_MARGIN, py, localHeight);

  x(px);
  y(py);
  width(right - px);
  height(bottom - py);
  screenWidth(localWidth);
  screenHeight(localHeight);
  title(step.Title);
  tip(step.Tip);
  visible(true);
 });
 cleanup(update);

 return overlay;
}
