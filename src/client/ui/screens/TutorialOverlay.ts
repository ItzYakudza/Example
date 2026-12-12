import { cleanup, create, effect, source } from "@rbxts/vide";
import { Players } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { TUTORIAL_STEPS } from "shared/config/Tutorial";
import { Theme } from "client/ui/theme/Theme";
import { FeatureButton } from "client/ui/components/FeatureButton";

const MASK_COLOR = Color3.fromRGB(0, 0, 0);
const TARGET_MARGIN = 4;
const OVERLAY_Z = Theme.layers.tutorial;
const TIP_HEIGHT = 176;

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

		// A named container may wrap the actual button (e.g. UpgradesButton
		// contains an ImageButton named Icon). Highlight the clickable control,
		// not its decorative label/container.
		let clickable: GuiObject | undefined;
		let clickableArea = 0;
		if (instance.IsA("GuiButton")) {
			clickable = instance;
			clickableArea = instance.AbsoluteSize.X * instance.AbsoluteSize.Y;
		} else {
			for (const child of instance.GetDescendants()) {
				if (!child.IsA("GuiButton") || !isVisibleInHierarchy(child, root)) continue;
				const size = child.AbsoluteSize;
				const area = size.X * size.Y;
				if (size.X > 0 && size.Y > 0 && area > clickableArea) {
					clickable = child;
					clickableArea = area;
				}
			}
		}

		const candidate = clickable ?? instance;
		const size = candidate.AbsoluteSize;
		if (size.X <= 0 || size.Y <= 0) continue;
		const area = size.X * size.Y;
		if (area > bestArea) {
			best = candidate;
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
	const stepNumber = source(1);
	const targetX = source(0);
	const targetY = source(0);
	const targetWidth = source(0);
	const targetHeight = source(0);
	const screenWidth = source(0);
	const screenHeight = source(0);
	const tipAtTop = source(true);
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui");

	const mask = (name: string, position: () => UDim2, size: () => UDim2) =>
		create("Frame")({
			Name: name,
			Position: position,
			Size: size,
			BackgroundColor3: MASK_COLOR,
			BackgroundTransparency: 0.28,
			BorderSizePixel: 0,
			Active: true,
			Selectable: false,
			ZIndex: OVERLAY_Z + 1,
		});

	const overlay = create("Frame")({
		Name: "TutorialOverlay",
		Size: UDim2.fromScale(1, 1),
		Position: UDim2.fromScale(0, 0),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Active: false,
		Visible: visible,
		ZIndex: OVERLAY_Z,
		[0]: mask("TutorialDimTop", () => UDim2.fromOffset(0, 0), () => UDim2.fromOffset(screenWidth(), targetY())),
		[1]: mask(
			"TutorialDimBottom",
			() => UDim2.fromOffset(0, targetY() + targetHeight()),
			() => UDim2.fromOffset(screenWidth(), math.max(0, screenHeight() - targetY() - targetHeight())),
		),
		[2]: mask("TutorialDimLeft", () => UDim2.fromOffset(0, targetY()), () => UDim2.fromOffset(targetX(), targetHeight())),
		[3]: mask(
			"TutorialDimRight",
			() => UDim2.fromOffset(targetX() + targetWidth(), targetY()),
			() => UDim2.fromOffset(math.max(0, screenWidth() - targetX() - targetWidth()), targetHeight()),
		),
		[4]: create("Frame")({
			Name: "TutorialTargetHighlight",
			Position: () => UDim2.fromOffset(targetX(), targetY()),
			Size: () => UDim2.fromOffset(targetWidth(), targetHeight()),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			Active: false,
			ZIndex: OVERLAY_Z + 2,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
			[1]: create("UIStroke")({ Color: Color3.fromRGB(255, 218, 92), Thickness: 4 }),
		}),
		[5]: create("Frame")({
			Name: "TutorialTip",
			Size: () => UDim2.fromOffset(math.max(300, math.min(560, screenWidth() - 32)), TIP_HEIGHT),
			Position: () => UDim2.fromOffset(screenWidth() / 2, tipAtTop() ? 24 : screenHeight() - 24),
			AnchorPoint: () => new Vector2(0.5, tipAtTop() ? 0 : 1),
			BackgroundColor3: Color3.fromRGB(30, 35, 67),
			BorderSizePixel: 0,
			Active: true,
			ZIndex: OVERLAY_Z + 3,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 20) }),
			[1]: create("UIStroke")({ Color: Color3.fromRGB(10, 13, 30), Thickness: 4 }),
			[2]: create("UIGradient")({
				Color: new ColorSequence(Color3.fromRGB(49, 58, 103), Color3.fromRGB(24, 28, 54)),
				Rotation: 90,
			}),
			[3]: create("Frame")({
				Name: "TipAccent",
				Size: UDim2.fromOffset(7, TIP_HEIGHT - 32),
				Position: UDim2.fromOffset(0, 16),
				BackgroundColor3: Color3.fromRGB(255, 207, 78),
				BorderSizePixel: 0,
				ZIndex: OVERLAY_Z + 4,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),
			[4]: create("TextLabel")({
				Name: "TipBadge",
				Size: UDim2.fromOffset(112, 26),
				Position: UDim2.fromOffset(22, 14),
				BackgroundColor3: Color3.fromRGB(35, 157, 205),
				BorderSizePixel: 0,
				Text: "TUTORIAL",
				TextColor3: Color3.fromRGB(255, 255, 255),
				TextSize: 14,
				FontFace: Theme.fonts.display,
				ZIndex: OVERLAY_Z + 4,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("UIStroke")({ Color: Color3.fromRGB(15, 75, 110), Thickness: 2 }),
			}),
			[5]: create("TextLabel")({
				Name: "TipStep",
				Size: UDim2.fromOffset(90, 24),
				Position: new UDim2(0.5, 0, 0, 15),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundTransparency: 1,
				Text: () => string.format("%02d / %02d", stepNumber(), TUTORIAL_STEPS.size()),
				TextColor3: Color3.fromRGB(190, 204, 235),
				TextSize: 15,
				FontFace: Theme.fonts.bold,
				TextXAlignment: Enum.TextXAlignment.Right,
				ZIndex: OVERLAY_Z + 4,
			}),
			[6]: create("TextLabel")({
				Name: "TipTitle",
				Size: new UDim2(1, -44, 0, 34),
				Position: UDim2.fromOffset(22, 48),
				BackgroundTransparency: 1,
				Text: title,
				TextColor3: Color3.fromRGB(255, 224, 135),
				TextSize: 24,
				FontFace: Theme.fonts.display,
				TextXAlignment: Enum.TextXAlignment.Left,
				TextTruncate: Enum.TextTruncate.AtEnd,
				ZIndex: OVERLAY_Z + 4,
				[0]: create("UIStroke")({ Color: Color3.fromRGB(22, 22, 38), Thickness: 2 }),
			}),
			[7]: create("TextLabel")({
				Name: "TipText",
				Size: new UDim2(1, -44, 0, 68),
				Position: UDim2.fromOffset(22, 82),
				BackgroundTransparency: 1,
				Text: tip,
				TextColor3: Color3.fromRGB(235, 239, 255),
				TextSize: 15,
				FontFace: Theme.fonts.regular,
				TextWrapped: true,
				TextXAlignment: Enum.TextXAlignment.Left,
				TextYAlignment: Enum.TextYAlignment.Top,
				ZIndex: OVERLAY_Z + 4,
			}),
			[8]: create("TextLabel")({
				Name: "TipHint",
				Size: UDim2.fromOffset(190, 18),
				Position: UDim2.fromOffset(22, 151),
				BackgroundTransparency: 1,
				Text: "FOLLOW THE HIGHLIGHT",
				TextColor3: Color3.fromRGB(127, 174, 211),
				TextSize: 11,
				FontFace: Theme.fonts.bold,
				TextXAlignment: Enum.TextXAlignment.Left,
				ZIndex: OVERLAY_Z + 4,
			}),
			[9]: create("Frame")({
				Name: "TipProgressTrack",
				Size: new UDim2(1, -44, 0, 5),
				Position: UDim2.fromOffset(22, TIP_HEIGHT - 10),
				BackgroundColor3: Color3.fromRGB(13, 18, 38),
				BorderSizePixel: 0,
				ZIndex: OVERLAY_Z + 4,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("Frame")({
					Name: "TipProgressFill",
					Size: () => UDim2.fromScale(stepNumber() / TUTORIAL_STEPS.size(), 1),
					BackgroundColor3: Color3.fromRGB(255, 211, 91),
					BorderSizePixel: 0,
					ZIndex: OVERLAY_Z + 5,
					[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				}),
			}),
			[10]: create("Frame")({
				Name: "SkipTutorialAnchor",
				Size: UDim2.fromOffset(82, 26),
				Position: new UDim2(1, -16, 0, 14),
				AnchorPoint: new Vector2(1, 0),
				BackgroundTransparency: 1,
				ZIndex: OVERLAY_Z + 5,
				[0]: FeatureButton({
					name: "SkipTutorial",
					size: UDim2.fromScale(1, 1),
					position: UDim2.fromScale(0.5, 0.5),
					anchorPoint: new Vector2(0.5, 0.5),
					text: "SKIP",
					textSize: 14,
					gradient: new ColorSequence(Color3.fromRGB(105, 110, 142), Color3.fromRGB(58, 63, 91)),
					cornerRadius: 10,
					lipHeight: 2,
					outlineColor: Color3.fromRGB(20, 24, 43),
					outlineThickness: 2,
					zIndex: OVERLAY_Z + 5,
					onClick: () => {
						dismissed(true);
						Network.fireServer("CompleteTutorial");
						visible(false);
					},
				}),
			}),
		}),
	});

	let alive = true;
	let currentApp: Instance | undefined;
	let currentTarget: GuiObject | undefined;
	const targetConnections: RBXScriptConnection[] = [];
	const appConnections: RBXScriptConnection[] = [];

	const disconnectAll = (connections: RBXScriptConnection[]) => {
		while (connections.size() > 0) {
			const connection = connections.pop();
			connection?.Disconnect();
		}
	};

	const clearTargetWatch = () => {
		disconnectAll(targetConnections);
		currentTarget = undefined;
	};

	const blockWithoutTarget = () => {
		const app = currentApp ?? playerGui.FindFirstChild("App");
		const scaleInstance = app?.FindFirstChildOfClass("UIScale");
		const currentScale = scaleInstance?.Scale ?? 1;
		const size = overlay.AbsoluteSize;
		if (currentScale <= 0 || size.X <= 0 || size.Y <= 0) {
			visible(false);
			return;
		}
		screenWidth(size.X / currentScale);
		screenHeight(size.Y / currentScale);
		targetX(0);
		targetY(0);
		targetWidth(0);
		targetHeight(0);
		visible(true);
	};

	let refresh: () => void = () => undefined;
	const bindTarget = (target: GuiObject) => {
		if (currentTarget === target) return;
		clearTargetWatch();
		currentTarget = target;

		let ancestor: Instance | undefined = target;
		while (ancestor && ancestor !== currentApp) {
			if (ancestor.IsA("GuiObject")) {
				targetConnections.push(ancestor.GetPropertyChangedSignal("AbsolutePosition").Connect(() => refresh()));
				targetConnections.push(ancestor.GetPropertyChangedSignal("AbsoluteSize").Connect(() => refresh()));
				targetConnections.push(ancestor.GetPropertyChangedSignal("Visible").Connect(() => refresh()));
			}
			if (ancestor.IsA("ScrollingFrame")) {
				targetConnections.push(ancestor.GetPropertyChangedSignal("CanvasPosition").Connect(() => refresh()));
			}
			ancestor = ancestor.Parent ?? undefined;
		}
		targetConnections.push(target.AncestryChanged.Connect(() => refresh()));
	};

	const bindApp = (app: Instance | undefined) => {
		if (currentApp === app) return;
		disconnectAll(appConnections);
		clearTargetWatch();
		currentApp = app;
		if (!app) return;
		appConnections.push(app.DescendantAdded.Connect(() => refresh()));
		appConnections.push(app.DescendantRemoving.Connect(() => refresh()));
	};

	refresh = () => {
		if (!alive) return;
		const data = PlayerDataController.getData();
		if (!data) {
			clearTargetWatch();
			blockWithoutTarget();
			return;
		}
		if (completed() === true || dismissed() || data.TutorialCompleted === true) {
			clearTargetWatch();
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
			clearTargetWatch();
			dismissed(true);
			visible(false);
			Network.fireServer("CompleteTutorial");
			return;
		}

		const step = TUTORIAL_STEPS[stepIndex];
		title(step.Title);
		tip(step.Tip);
		stepNumber(stepIndex + 1);

		if (step.ClosePanel && UiStore.active() === step.ClosePanel) {
			UiStore.close();
			clearTargetWatch();
			blockWithoutTarget();
			return;
		}

		const app = currentApp ?? playerGui.FindFirstChild("App");
		if (!app) {
			clearTargetWatch();
			blockWithoutTarget();
			return;
		}

		const target = findTarget(app, step.Target);
		if (!target) {
			clearTargetWatch();
			blockWithoutTarget();
			return;
		}
		bindTarget(target);

		const scaleInstance = app.FindFirstChildOfClass("UIScale");
		const scale = scaleInstance?.Scale ?? 1;
		const overlayPosition = overlay.AbsolutePosition;
		const overlaySize = overlay.AbsoluteSize;
		if (scale <= 0 || overlaySize.X <= 0 || overlaySize.Y <= 0) {
			blockWithoutTarget();
			return;
		}

		const targetPosition = target.AbsolutePosition;
		const targetSize = target.AbsoluteSize;
		const localWidth = overlaySize.X / scale;
		const localHeight = overlaySize.Y / scale;
		const rawLeft = (targetPosition.X - overlayPosition.X) / scale;
		const rawTop = (targetPosition.Y - overlayPosition.Y) / scale;
		const rawRight = rawLeft + targetSize.X / scale;
		const rawBottom = rawTop + targetSize.Y / scale;

		if (rawRight <= 0 || rawBottom <= 0 || rawLeft >= localWidth || rawTop >= localHeight) {
			blockWithoutTarget();
			return;
		}

		const left = math.clamp(rawLeft - TARGET_MARGIN, 0, localWidth);
		const top = math.clamp(rawTop - TARGET_MARGIN, 0, localHeight);
		const right = math.clamp(rawRight + TARGET_MARGIN, left, localWidth);
		const bottom = math.clamp(rawBottom + TARGET_MARGIN, top, localHeight);

		targetX(left);
		targetY(top);
		targetWidth(right - left);
		targetHeight(bottom - top);
		screenWidth(localWidth);
		screenHeight(localHeight);
		tipAtTop((top + bottom) / 2 > localHeight * 0.52);
		visible(true);
	};

	bindApp(playerGui.FindFirstChild("App") ?? undefined);
	const playerGuiAdded = playerGui.ChildAdded.Connect((child) => {
		if (child.Name === "App") bindApp(child);
		refresh();
	});
	const playerGuiRemoving = playerGui.ChildRemoved.Connect((child) => {
		if (child === currentApp) bindApp(undefined);
		refresh();
	});
	const dataConnection = PlayerDataController.onChanged.connect(() => refresh());
	const overlaySizeConnection = overlay.GetPropertyChangedSignal("AbsoluteSize").Connect(() => refresh());

	effect(() => {
		completed();
		dismissed();
		rebirthOpen();
		upgradeOpen();
		UiStore.active();
		refresh();
	});

	task.defer(() => refresh());
	cleanup(() => {
		alive = false;
		playerGuiAdded.Disconnect();
		playerGuiRemoving.Disconnect();
		dataConnection.Disconnect();
		overlaySizeConnection.Disconnect();
		disconnectAll(appConnections);
		clearTargetWatch();
	});
	return overlay;
}
