import { cleanup, create, effect, source } from "@rbxts/vide";
import { Players } from "@rbxts/services";
import { Network } from "shared/network/Network";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { TUTORIAL_STEPS } from "shared/config/Tutorial";
import { Theme } from "client/ui/theme/Theme";
import { FeatureButton } from "client/ui/components/FeatureButton";

const MASK_COLOR = Color3.fromRGB(5, 8, 20);
const TARGET_MARGIN = 7;
const TIP_HEIGHT = 148;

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
			BackgroundTransparency: 0.38,
			BorderSizePixel: 0,
			Active: true,
			Selectable: false,
			ZIndex: 0,
		});

	const overlay = create("Frame")({
		Name: "TutorialOverlay",
		Size: UDim2.fromScale(1, 1),
		Position: UDim2.fromScale(0, 0),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Active: false,
		Visible: visible,
		[0]: mask("TutorialDimTop", () => UDim2.fromOffset(0, 0), () => UDim2.fromOffset(screenWidth(), targetY() + 1)),
		[1]: mask(
			"TutorialDimBottom",
			() => UDim2.fromOffset(0, targetY() + targetHeight() - 1),
			() => UDim2.fromOffset(screenWidth(), math.max(0, screenHeight() - targetY() - targetHeight() + 1)),
		),
		[2]: mask("TutorialDimLeft", () => UDim2.fromOffset(0, targetY() - 1), () => UDim2.fromOffset(targetX() + 1, targetHeight() + 2)),
		[3]: mask(
			"TutorialDimRight",
			() => UDim2.fromOffset(targetX() + targetWidth() - 1, targetY() - 1),
			() => UDim2.fromOffset(math.max(0, screenWidth() - targetX() - targetWidth() + 1), targetHeight() + 2),
		),
		[4]: create("Frame")({
			Name: "TutorialTargetHighlight",
			Position: () => UDim2.fromOffset(targetX(), targetY()),
			Size: () => UDim2.fromOffset(targetWidth(), targetHeight()),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			Active: false,
			ZIndex: 1,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
			[1]: create("UIStroke")({ Color: Color3.fromRGB(255, 218, 92), Thickness: 4 }),
		}),
		[5]: create("Frame")({
			Name: "TutorialTip",
			Size: () => UDim2.fromOffset(math.max(240, math.min(480, screenWidth() - 24)), TIP_HEIGHT),
			Position: () => UDim2.fromOffset(screenWidth() / 2, tipAtTop() ? 18 : screenHeight() - 18),
			AnchorPoint: () => new Vector2(0.5, tipAtTop() ? 0 : 1),
			BackgroundColor3: Color3.fromRGB(31, 37, 66),
			BorderSizePixel: 0,
			Active: true,
			ZIndex: 2,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
			[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 3 }),
			[2]: create("UIGradient")({
				Color: new ColorSequence(Color3.fromRGB(54, 65, 112), Color3.fromRGB(25, 30, 55)),
				Rotation: 90,
			}),
			[3]: create("Frame")({
				Name: "TipAccent",
				Size: UDim2.fromOffset(5, TIP_HEIGHT - 24),
				Position: UDim2.fromOffset(0, 12),
				BackgroundColor3: Color3.fromRGB(79, 205, 255),
				BorderSizePixel: 0,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),
			[4]: create("TextLabel")({
				Name: "TipBadge",
				Size: UDim2.fromOffset(106, 20),
				Position: UDim2.fromOffset(18, 12),
				BackgroundTransparency: 1,
				Text: "QUICK START",
				TextColor3: Color3.fromRGB(104, 213, 255),
				TextSize: 12,
				FontFace: Theme.fonts.bold,
				TextXAlignment: Enum.TextXAlignment.Left,
			}),
			[5]: create("TextLabel")({
				Name: "TipStep",
				Size: UDim2.fromOffset(76, 20),
				Position: new UDim2(1, -112, 0, 12),
				BackgroundTransparency: 1,
				Text: () => string.format("%02d / %02d", stepNumber(), TUTORIAL_STEPS.size()),
				TextColor3: Color3.fromRGB(177, 190, 225),
				TextSize: 12,
				FontFace: Theme.fonts.bold,
				TextXAlignment: Enum.TextXAlignment.Right,
			}),
			[6]: create("TextLabel")({
				Name: "TipTitle",
				Size: new UDim2(1, -36, 0, 30),
				Position: UDim2.fromOffset(18, 34),
				BackgroundTransparency: 1,
				Text: title,
				TextColor3: Color3.fromRGB(255, 255, 255),
				TextSize: 21,
				FontFace: Theme.fonts.display,
				TextXAlignment: Enum.TextXAlignment.Left,
				TextTruncate: Enum.TextTruncate.AtEnd,
				[0]: create("UIStroke")({ Color: Color3.fromRGB(15, 19, 38), Thickness: 1.5 }),
			}),
			[7]: create("TextLabel")({
				Name: "TipText",
				Size: new UDim2(1, -36, 0, 48),
				Position: UDim2.fromOffset(18, 66),
				BackgroundTransparency: 1,
				Text: tip,
				TextColor3: Color3.fromRGB(220, 228, 248),
				TextSize: 14,
				FontFace: Theme.fonts.regular,
				TextWrapped: true,
				TextXAlignment: Enum.TextXAlignment.Left,
				TextYAlignment: Enum.TextYAlignment.Top,
			}),
			[8]: create("Frame")({
				Name: "TipProgressTrack",
				Size: new UDim2(1, -36, 0, 5),
				Position: UDim2.fromOffset(18, TIP_HEIGHT - 12),
				BackgroundColor3: Color3.fromRGB(14, 19, 39),
				BorderSizePixel: 0,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("Frame")({
					Name: "TipProgressFill",
					Size: () => UDim2.fromScale(stepNumber() / TUTORIAL_STEPS.size(), 1),
					BackgroundColor3: Color3.fromRGB(75, 205, 255),
					BorderSizePixel: 0,
					[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				}),
			}),
			[9]: create("Frame")({
				Name: "SkipTutorialAnchor",
				Size: UDim2.fromOffset(78, 24),
				Position: new UDim2(1, -14, 0, 10),
				AnchorPoint: new Vector2(1, 0),
				BackgroundTransparency: 1,
				[0]: FeatureButton({
					name: "SkipTutorial",
					size: UDim2.fromScale(1, 1),
					position: UDim2.fromScale(0.5, 0.5),
					anchorPoint: new Vector2(0.5, 0.5),
					text: "SKIP",
					textSize: 12,
					gradient: new ColorSequence(Color3.fromRGB(93, 105, 145), Color3.fromRGB(53, 62, 94)),
					cornerRadius: 8,
					lipHeight: 2,
					outlineColor: Color3.fromRGB(18, 23, 45),
					outlineThickness: 2,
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

	// Never cover the entire screen when a target is temporarily unavailable.
	// The previous full-screen fallback trapped input and could soft-lock onboarding.
	const hideUntilTarget = () => {
		visible(false);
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
			hideUntilTarget();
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
			hideUntilTarget();
			return;
		}

		const app = currentApp ?? playerGui.FindFirstChild("App");
		if (!app) {
			clearTargetWatch();
			hideUntilTarget();
			return;
		}

		const target = findTarget(app, step.Target);
		if (!target) {
			clearTargetWatch();
			hideUntilTarget();
			return;
		}
		bindTarget(target);

		const scaleInstance = app.FindFirstChildOfClass("UIScale");
		const scale = scaleInstance?.Scale ?? 1;
		const overlayPosition = overlay.AbsolutePosition;
		const overlaySize = overlay.AbsoluteSize;
		if (scale <= 0 || overlaySize.X <= 0 || overlaySize.Y <= 0) {
			hideUntilTarget();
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
			hideUntilTarget();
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
		dataConnection();
		overlaySizeConnection.Disconnect();
		disconnectAll(appConnections);
		clearTargetWatch();
	});
	return overlay;
}
