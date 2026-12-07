import { cleanup, create, effect, root, source, spring } from "@rbxts/vide";
import { Players, UserInputService, Workspace } from "@rbxts/services";
import { stopUpgradeCamera } from "client/controllers/UpgradeCameraController";
import { UpgradeController } from "client/controllers/UpgradeController";
import { SimButton } from "client/ui/components/SimButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { getUpgrade, UpgradeDef, upgradeCost } from "shared/config/Upgrades";
import {
	CATEGORY_UPGRADE_TREES,
	categoryUpgradeKey,
	getUpgradeCategory,
	getUpgradeNode,
	MAIN_UPGRADE_TREE,
	toRomanNumeral,
	UPGRADE_CATEGORIES,
	UpgradeCategoryId,
	UpgradeTreeNode,
} from "shared/config/UpgradeTree";
import { formatCompact, formatGrouped } from "shared/utils/FormatNumber";

const NODE_WIDTH = 250;
const NODE_HEIGHT = 190;
const CANVAS_PADDING = 180;
const SIDEBAR_WIDTH = 208;
const HEADER_HEIGHT = 58;
const FOOTER_HEIGHT = 76;
const MIN_ZOOM = 0.12;
const MAX_ZOOM = 2.4;

interface CanvasMetrics {
	width: number;
	height: number;
	minX: number;
	minY: number;
}

function measureTree(nodes: readonly UpgradeTreeNode[]): CanvasMetrics {
	let minX = 0;
	let minY = 0;
	let maxX = NODE_WIDTH;
	let maxY = NODE_HEIGHT;

	if (nodes.size() > 0) {
		minX = math.huge;
		minY = math.huge;
		maxX = -math.huge;
		maxY = -math.huge;

		for (const node of nodes) {
			minX = math.min(minX, node.X);
			minY = math.min(minY, node.Y);
			maxX = math.max(maxX, node.X + NODE_WIDTH);
			maxY = math.max(maxY, node.Y + NODE_HEIGHT);
		}
	}

	return {
		width: maxX - minX + CANVAS_PADDING * 2,
		height: maxY - minY + CANVAS_PADDING * 2,
		minX,
		minY,
	};
}

function nodeDataKey(node: UpgradeTreeNode): string {
	return node.Type === "Category" ? categoryUpgradeKey(node.Id as UpgradeCategoryId) : node.UpgradeId!;
}

function nodeTitle(node: UpgradeTreeNode): string {
	if (node.Type === "Category") return getUpgradeCategory(node.Id)?.Name ?? node.Id;
	const def = node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	if (!def) return node.Id;
	const nodeLevel = node.Level ?? 1;
	return `${def.Name} ${toRomanNumeral(nodeLevel)}`;
}

function nodeDescription(node: UpgradeTreeNode): string {
	if (node.Type === "Category") return getUpgradeCategory(node.Id)?.Description ?? "Unlock a new upgrade path";
	const def = node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	return def ? def.Describe(node.Level ?? 1) : "";
}

function getNodeState(node: UpgradeTreeNode, active: () => boolean) {
	const def: UpgradeDef | undefined = node.Type === "Upgrade" && node.UpgradeId ? getUpgrade(node.UpgradeId) : undefined;
	const categoryDef = node.Type === "Category" ? getUpgradeCategory(node.Id) : undefined;
	const nodeLevel = node.Level ?? 1;
	const dataKey = nodeDataKey(node);

	const ownLevel = PlayerDataStore.pickFrom<number>(
		["Upgrades", dataKey],
		(data) => (data.Upgrades as Record<string, number | undefined>)[dataKey] ?? 0,
	);
	const parentNode = node.Parent ? getUpgradeNode(node.Parent) : undefined;
	const parentKey = parentNode ? nodeDataKey(parentNode) : undefined;
	const parentLevel = parentKey
		? PlayerDataStore.pickFrom<number>(
				["Upgrades", parentKey],
				(data) => (data.Upgrades as Record<string, number | undefined>)[parentKey] ?? 0,
			)
		: undefined;
	const gems = PlayerDataStore.get<number>(["Gems"]);
	const rebirths = PlayerDataStore.get<number>(["Rebirths"]);

	const level = () => ownLevel() ?? 0;
	const parentPurchased = () =>
		!parentNode ||
		(parentLevel?.() ?? 0) >= (parentNode.Type === "Category" ? 1 : (parentNode.Level ?? 1));
	const purchased = () => (categoryDef ? level() > 0 : nodeLevel <= level());
	const visible = () => purchased() || parentPurchased();
	const lockedByRebirth = () => def !== undefined && (rebirths() ?? 0) < def.RequiredRebirths;
	const cost = () => (def ? upgradeCost(def, nodeLevel - 1) : (categoryDef?.BaseCost ?? 0));
	const canBuy = () => {
		if (!visible() || !parentPurchased() || (gems() ?? 0) < cost()) return false;
		if (categoryDef) return !purchased();
		return def !== undefined && !purchased() && level() === nodeLevel - 1 && !lockedByRebirth();
	};
	const actionText = () => {
		if (categoryDef) return purchased() ? "OPEN MAP" : "UNLOCK PATH";
		if (purchased()) return "OWNED";
		if (lockedByRebirth()) return "LOCKED";
		if (!parentPurchased()) return "LOCKED";
		return "PURCHASE";
	};
	const status = () => {
		const availability = purchased() ? "Owned" : "Available";
		if (categoryDef) return purchased() ? "PATH UNLOCKED" : parentPurchased() ? "NEW PATH" : "LOCKED PATH";
		if (availability === "Owned") return "PURCHASED";
		if (lockedByRebirth()) return "REQUIRES " + formatGrouped(def!.RequiredRebirths) + " REBIRTHS";
		if (!parentPurchased()) return "PREREQUISITE REQUIRED";
		return "AVAILABLE UPGRADE";
	};
	const subtitle = () => {
		if (categoryDef) return categoryDef.Description;
		if (!def) return "";
		if (lockedByRebirth()) return "Requires " + formatGrouped(def.RequiredRebirths) + " rebirths";
		return purchased() ? def.Describe(nodeLevel) : def.Describe(nodeLevel - 1) + "  →  " + def.Describe(nodeLevel);
	};

	return {
		def,
		categoryDef,
		nodeLevel,
		level,
		parentPurchased,
		purchased,
		visible,
		lockedByRebirth,
		cost,
		canBuy,
		actionText,
		status,
		subtitle,
		gems,
	};
}

function raiseZIndex(instance: Instance, value: number) {
	if (instance.IsA("GuiObject")) instance.ZIndex = value;
	for (const child of instance.GetDescendants()) {
		if (child.IsA("GuiObject")) child.ZIndex = value;
	}
}

function ConnectionLine(
	parent: UpgradeTreeNode,
	child: UpgradeTreeNode,
	metrics: CanvasMetrics,
	index: number,
	active: () => boolean,
) {
	const fromX = CANVAS_PADDING + parent.X - metrics.minX + NODE_WIDTH / 2;
	const fromY = CANVAS_PADDING + parent.Y - metrics.minY + NODE_HEIGHT / 2;
	const toX = CANVAS_PADDING + child.X - metrics.minX + NODE_WIDTH / 2;
	const toY = CANVAS_PADDING + child.Y - metrics.minY + NODE_HEIGHT / 2;
	const dx = toX - fromX;
	const dy = toY - fromY;
	const distance = math.max(math.sqrt(dx * dx + dy * dy) - NODE_WIDTH, 1);
	const angle = math.deg(math.atan2(dy, dx));
	const ux = dx / math.max(math.sqrt(dx * dx + dy * dy), 1);
	const uy = dy / math.max(math.sqrt(dx * dx + dy * dy), 1);
	const revealTarget = source(0);
	const [reveal] = spring(revealTarget, 0.16, 0.72);
	const activeTarget = source(0);
	const [activeBlend] = spring(activeTarget, 0.16, 0.72);
	const childActiveTarget = source(0);
	const [childActive] = spring(childActiveTarget, 0.16, 0.72);
	const parentState = getNodeState(parent, active);
	const childState = getNodeState(child, active);

	effect(() => {
		activeTarget(parentState.purchased() ? 1 : 0);
		childActiveTarget(childState.purchased() ? 1 : 0);
	});
	task.delay(index * 0.018, () => revealTarget(1));

	return create("Frame")({
		Name: "Connection_" + child.Id,
		AnchorPoint: new Vector2(0, 0.5),
		Size: UDim2.fromOffset(distance, 5),
		Position: UDim2.fromOffset(fromX + ux * NODE_WIDTH / 2, fromY + uy * NODE_HEIGHT / 2),
		Rotation: angle,
		BackgroundColor3: () =>
			parentState.purchased() && childState.purchased()
				? Color3.fromRGB(130, 245, 255)
				: parentState.purchased()
					? Color3.fromRGB(74, 185, 210)
					: Color3.fromRGB(43, 72, 104),
		BackgroundTransparency: () => 1 - reveal() * (0.4 + activeBlend() * 0.45 + childActive() * 0.15),
		BorderSizePixel: 0,
		ZIndex: 1,
		[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
	});
}

function UpgradeNodeCard(
	node: UpgradeTreeNode,
	position: Vector2,
	index: number,
	active: () => boolean,
	openCategory: (id: UpgradeCategoryId) => void,
	selectNode: (id: string) => void,
	setHoveredNode: (id: string | undefined) => void,
) {
	const state = getNodeState(node, active);
	const { def, categoryDef, nodeLevel } = state;
	const appearTarget = source(0);
	const [appearScale] = spring(appearTarget, 0.18, 0.7);
	const slideTarget = source(18);
	const [slideY] = spring(slideTarget, 0.18, 0.68);
	let alive = true;
	let hasAppeared = false;

	cleanup(() => {
		alive = false;
	});

	effect(() => {
		if (!state.visible() || hasAppeared) return;
		hasAppeared = true;
		task.delay(math.min(index, 10) * 0.035, () => {
			if (!alive || !state.visible()) return;
			appearTarget(1);
			slideTarget(0);
		});
	});

	const purchased = state.purchased;
	const isCategory = categoryDef !== undefined;
	const cardColor = () => {
		if (isCategory) {
			return purchased() ? Color3.fromRGB(19, 75, 72) : Color3.fromRGB(25, 43, 72);
		}
		if (purchased()) return Color3.fromRGB(35, 55, 67);
		if (state.lockedByRebirth() || !state.parentPurchased()) return Color3.fromRGB(23, 30, 53);
		return Color3.fromRGB(28, 43, 75);
	};
	const strokeColor = () => {
		if (isCategory && purchased()) return Color3.fromRGB(95, 235, 190);
		if (purchased()) return Color3.fromRGB(100, 210, 220);
		if (state.lockedByRebirth() || !state.parentPurchased()) return Color3.fromRGB(65, 83, 122);
		return Color3.fromRGB(83, 151, 218);
	};

	const action = SimButton({
		name: "Action",
		text: state.actionText,
		size: UDim2.fromOffset(218, 42),
		position: new UDim2(0.5, 0, 1, -10),
		anchorPoint: new Vector2(0.5, 1),
		textSize: 20,
		color: () =>
			state.purchased()
				? Color3.fromRGB(45, 125, 130)
				: state.canBuy()
					? Color3.fromRGB(45, 170, 115)
					: Color3.fromRGB(67, 75, 105),
		strokeColor: () => (purchased() ? Color3.fromRGB(105, 110, 130) : strokeColor()),
		disabled: () => (categoryDef ? !purchased() && !state.canBuy() : !state.canBuy()),
		onClick: () => {
			if (categoryDef) {
				if (purchased()) openCategory(categoryDef.Id);
				else UpgradeController.unlockCategory(categoryDef.Id);
			} else if (def) {
				UpgradeController.buy(`${def.Name} ${toRomanNumeral(nodeLevel)}`);
			}
		},
	});
	raiseZIndex(action, 7);

	return create("Frame")({
		Name: node.Id,
		Size: UDim2.fromOffset(NODE_WIDTH, NODE_HEIGHT),
		Position: () => UDim2.fromOffset(position.X, position.Y + slideY()),
		BackgroundColor3: cardColor,
		BorderSizePixel: 0,
		Visible: state.visible,
		ZIndex: 2,
		[0]: create("UIScale")({ Scale: appearScale }),
		[1]: create("UICorner")({ CornerRadius: new UDim(0, 14) }),
		[2]: create("UIStroke")({
			Color: strokeColor,
			Thickness: 2.5,
			Transparency: () => (purchased() ? 0.05 : 0.12),
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		[3]: create("UIGradient")({
			Rotation: 90,
			Color: new ColorSequence(
				Color3.fromRGB(255, 255, 255),
				Color3.fromRGB(170, 190, 220),
			),
			Transparency: new NumberSequence([
				new NumberSequenceKeypoint(0, 0.9),
				new NumberSequenceKeypoint(1, 0.98),
			]),
		}),
		[4]: create("TextLabel")({
			Name: "Type",
			Size: UDim2.fromOffset(110, 18),
			Position: UDim2.fromOffset(13, 9),
			BackgroundTransparency: 1,
			Text: isCategory ? "SPECIALIZATION" : "UPGRADE",
			TextColor3: isCategory ? Color3.fromRGB(115, 235, 208) : Color3.fromRGB(130, 190, 245),
			TextSize: 11,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 3,
		}),
		[5]: create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, -24, 0, 32),
			Position: UDim2.fromOffset(12, 28),
			BackgroundTransparency: 1,
			Text: nodeTitle(node),
			TextColor3: Color3.fromRGB(242, 248, 255),
			TextSize: 23,
			FontFace: Theme.fonts.display,
			TextTruncate: Enum.TextTruncate.AtEnd,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 3,
		}),
		[6]: create("TextLabel")({
			Name: "Description",
			Size: new UDim2(1, -24, 0, 43),
			Position: UDim2.fromOffset(12, 65),
			BackgroundTransparency: 1,
			Text: state.subtitle,
			TextColor3: Color3.fromRGB(190, 210, 232),
			TextSize: 14,
			FontFace: Theme.fonts.regular,
			TextWrapped: true,
			TextYAlignment: Enum.TextYAlignment.Top,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 3,
		}),
		[7]: create("TextLabel")({
			Name: "Status",
			Size: new UDim2(1, -24, 0, 18),
			Position: UDim2.fromOffset(12, 111),
			BackgroundTransparency: 1,
			Text: state.status,
			TextColor3: () => purchased() ? Color3.fromRGB(125, 245, 205) : Color3.fromRGB(155, 190, 225),
			TextSize: 12,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 3,
		}),
		[8]: create("TextLabel")({
			Name: "Cost",
			Size: UDim2.fromOffset(210, 24),
			Position: UDim2.fromOffset(12, 132),
			BackgroundTransparency: 1,
			Text: () => purchased() ? (categoryDef ? "PATH AVAILABLE" : "LEVEL " + toRomanNumeral(math.max(state.level(), nodeLevel))) : formatCompact(state.cost()),
			TextColor3: Color3.fromRGB(118, 226, 255),
			TextSize: 17,
			FontFace: Theme.fonts.display,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 3,
		}),
		[9]: create("TextButton")({
			Name: "Select",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Text: "",
			AutoButtonColor: false,
			ZIndex: 4,
			Activated: () => selectNode(node.Id),
			MouseEnter: () => setHoveredNode(node.Id),
			MouseLeave: () => setHoveredNode(undefined),
		}),
		[10]: action,
	});
}

function buildMap(
	nodes: readonly UpgradeTreeNode[],
	active: () => boolean,
	openCategory: (id: UpgradeCategoryId) => void,
	selectNode: (id: string) => void,
	setHoveredNode: (id: string | undefined) => void,
	zoom: () => number,
	panX: () => number,
	panY: () => number,
) {
	const metrics = measureTree(nodes);
	const children: Record<number, Instance> = {
		[0]: create("UIScale")({ Scale: zoom }),
	};
	const idToNode = new Map<string, UpgradeTreeNode>();
	for (const node of nodes) idToNode.set(node.Id, node);

	let edgeIndex = 1;
	for (const node of nodes) {
		if (!node.Parent) continue;
		const parent = idToNode.get(node.Parent);
		if (!parent) continue;
		children[edgeIndex] = ConnectionLine(parent, node, metrics, edgeIndex, active);
		edgeIndex++;
	}

	let nodeIndex = 100;
	for (const node of nodes) {
		const x = CANVAS_PADDING + node.X - metrics.minX;
		const y = CANVAS_PADDING + node.Y - metrics.minY;
		children[nodeIndex] = UpgradeNodeCard(
			node,
			new Vector2(x, y),
			nodeIndex - 100,
			active,
			openCategory,
			selectNode,
			setHoveredNode,
		);
		nodeIndex++;
	}

	const canvas = create("Frame")({
		Name: "UpgradeCanvas",
		Size: UDim2.fromOffset(metrics.width, metrics.height),
		Position: () => UDim2.fromOffset(panX(), panY()),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ClipsDescendants: false,
		ZIndex: 1,
		...children,
	});

	return { canvas, width: metrics.width, height: metrics.height };
}

function CategoryPicker(
	activeCategory: () => UpgradeCategoryId | undefined,
	openCategory: (id: UpgradeCategoryId) => void,
	open: () => boolean,
) {
	const children: Record<number, Instance> = {
		[0]: create("UIStroke")({
			Color: Color3.fromRGB(52, 117, 151),
			Transparency: 0.78,
			Thickness: 1,
		}),
		[1]: create("TextLabel")({
			Name: "SectionTitle",
			Size: new UDim2(1, -20, 0, 30),
			Position: UDim2.fromOffset(10, 22),
			BackgroundTransparency: 1,
			Text: "UPGRADE PATHS",
			TextColor3: Color3.fromRGB(171, 207, 228),
			TextSize: 14,
			FontFace: Theme.fonts.display,
			TextXAlignment: Enum.TextXAlignment.Center,
			ZIndex: 4,
		}),
		[2]: create("TextLabel")({
			Name: "SectionHint",
			Size: new UDim2(1, -22, 0, 34),
			Position: UDim2.fromOffset(11, 52),
			BackgroundTransparency: 1,
			Text: "Unlock paths from the main tree",
			TextColor3: Color3.fromRGB(104, 137, 165),
			TextSize: 11,
			FontFace: Theme.fonts.regular,
			TextWrapped: true,
			ZIndex: 4,
		}),
	};

	const centerX = 100;
	const centerY = 235;
	const radius = 76;
	const categoryCount = UPGRADE_CATEGORIES.size();

	for (let index = 0; index < categoryCount; index++) {
		const category = UPGRADE_CATEGORIES[index];
		const angle = -math.pi / 2 + (math.pi * 2 * index) / categoryCount;
		const x = centerX + math.cos(angle) * radius - 36;
		const y = centerY + math.sin(angle) * radius - 36;
		const purchasedSource = PlayerDataStore.getWhen<number>(
			open,
			["Upgrades", categoryUpgradeKey(category.Id)],
		);
		const isPurchased = () => (purchasedSource() ?? 0) > 0;
		const isActive = () => activeCategory() === category.Id;

		children[index + 3] = create("TextButton")({
			Name: category.Id,
			Size: UDim2.fromOffset(72, 72),
			Position: UDim2.fromOffset(x, y),
			BackgroundColor3: () =>
				isActive()
					? Color3.fromRGB(38, 125, 132)
					: isPurchased()
						? Color3.fromRGB(29, 82, 88)
						: Color3.fromRGB(30, 40, 63),
			BorderSizePixel: 0,
			AutoButtonColor: false,
			Text: category.Name,
			TextColor3: () => isPurchased() ? Color3.fromRGB(229, 255, 250) : Color3.fromRGB(123, 145, 170),
			TextSize: 11,
			FontFace: Theme.fonts.bold,
			TextWrapped: true,
			ZIndex: 4,
			Activated: () => {
				if (isPurchased()) openCategory(category.Id);
			},
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({
				Color: () => isActive() ? Color3.fromRGB(138, 245, 235) : isPurchased() ? Color3.fromRGB(76, 194, 180) : Color3.fromRGB(65, 87, 122),
				Thickness: () => isActive() ? 3 : 2,
				Transparency: () => isPurchased() ? 0.12 : 0.45,
			}),
		});
	}

	children[6] = create("TextLabel")({
		Name: "CurrentPath",
		Size: new UDim2(1, -18, 0, 50),
		Position: UDim2.fromOffset(9, 340),
		BackgroundTransparency: 1,
		Text: () => {
			const id = activeCategory();
			return id ? (getUpgradeCategory(id)?.Name ?? id) : "MAIN TREE";
		},
		TextColor3: Color3.fromRGB(142, 220, 235),
		TextSize: 17,
		FontFace: Theme.fonts.display,
		TextWrapped: true,
		ZIndex: 4,
	});

	return create("Frame")({
		Name: "CategoryPicker",
		Size: new UDim2(0, SIDEBAR_WIDTH, 1, -(HEADER_HEIGHT + FOOTER_HEIGHT)),
		Position: UDim2.fromOffset(0, HEADER_HEIGHT),
		BackgroundColor3: Color3.fromRGB(8, 16, 31),
		BackgroundTransparency: 0.08,
		BorderSizePixel: 0,
		ZIndex: 3,
		...children,
	});
}

export function UpgradesPanel() {
	stopUpgradeCamera();

	const previousTree = Workspace.FindFirstChild("ClientUpgradeTree");
	if (previousTree) previousTree.Destroy();

	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	for (const child of playerGui.GetChildren()) {
		if (child.IsA("SurfaceGui") && string.sub(child.Name, 1, 15) === "UpgradeSurface_") child.Destroy();
	}

	const open = UiStore.isOpen("upgrades");
	const selectedCategory = source<UpgradeCategoryId | undefined>(undefined);
	const selectedNodeId = source<string | undefined>(undefined);
	const hoveredNodeId = source<string | undefined>(undefined);
	const zoom = source(1);
	const panX = source(0);
	const panY = source(0);
	let currentNodes: readonly UpgradeTreeNode[] = MAIN_UPGRADE_TREE;
	function getCurrentNodes(): readonly UpgradeTreeNode[] {
		return currentNodes;
	}

	const gemsSource = PlayerDataStore.getWhen<number>(open, ["Gems"]);
	const rebirthsSource = PlayerDataStore.getWhen<number>(open, ["Rebirths"]);

	const viewportChildren: Record<number, Instance> = {
		[0]: create("UIGradient")({
			Rotation: 125,
			Color: new ColorSequence([
				new ColorSequenceKeypoint(0, Color3.fromRGB(15, 38, 65)),
				new ColorSequenceKeypoint(0.48, Color3.fromRGB(8, 19, 39)),
				new ColorSequenceKeypoint(1, Color3.fromRGB(4, 9, 22)),
			]),
		}),
	};

	// Fixed constellation points add depth without external assets.
	for (let index = 0; index < 34; index++) {
		const x = (index * 173 + 47) % 1370;
		const y = (index * 97 + 29) % 760;
		const diameter = index % 7 === 0 ? 4 : 2;
		viewportChildren[index + 1] = create("Frame")({
			Name: "Star_" + index,
			Size: UDim2.fromOffset(diameter, diameter),
			Position: UDim2.fromOffset(x, y),
			BackgroundColor3: Color3.fromRGB(114, 180, 220),
			BackgroundTransparency: index % 3 === 0 ? 0.42 : 0.72,
			BorderSizePixel: 0,
			ZIndex: 0,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		});
	}

	const viewport = create("Frame")({
		Name: "TreeViewport",
		Size: new UDim2(1, -SIDEBAR_WIDTH, 1, -(HEADER_HEIGHT + FOOTER_HEIGHT)),
		Position: UDim2.fromOffset(SIDEBAR_WIDTH, HEADER_HEIGHT),
		BackgroundColor3: Color3.fromRGB(5, 11, 25),
		BackgroundTransparency: 0.12,
		BorderSizePixel: 0,
		ClipsDescendants: true,
		Active: true,
		ZIndex: 1,
		...viewportChildren,
	});

	const titleBar = create("Frame")({
		Name: "TreeHeader",
		Size: new UDim2(1, 0, 0, HEADER_HEIGHT),
		BackgroundColor3: Color3.fromRGB(8, 15, 31),
		BackgroundTransparency: 0.04,
		BorderSizePixel: 0,
		ZIndex: 5,
		[0]: create("UIStroke")({
			Color: Color3.fromRGB(61, 143, 177),
			Transparency: 0.75,
			Thickness: 1,
		}),
		[1]: create("TextLabel")({
			Name: "Title",
			Size: UDim2.fromOffset(520, 34),
			Position: UDim2.fromOffset(22, 5),
			BackgroundTransparency: 1,
			Text: "UPGRADE CONSTELLATION",
			TextColor3: Color3.fromRGB(235, 246, 255),
			TextSize: 25,
			FontFace: Theme.fonts.display,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 6,
		}),
		[2]: create("TextLabel")({
			Name: "MapTitle",
			Size: UDim2.fromOffset(360, 20),
			Position: UDim2.fromOffset(24, 35),
			BackgroundTransparency: 1,
			Text: () => {
				const id = selectedCategory();
				return id ? (getUpgradeCategory(id)?.Name ?? "SPECIALIZATION") : "MAIN UPGRADE TREE";
			},
			TextColor3: Color3.fromRGB(109, 192, 219),
			TextSize: 12,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 6,
		}),
		[3]: create("TextLabel")({
			Name: "ControlsHint",
			Size: UDim2.fromOffset(210, 24),
			Position: new UDim2(1, -280, 0, 17),
			BackgroundTransparency: 1,
			Text: "DRAG TO MOVE   •   SCROLL TO ZOOM",
			TextColor3: Color3.fromRGB(117, 147, 177),
			TextSize: 12,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Right,
			ZIndex: 6,
		}),
		[4]: SimButton({
			name: "BackToMainTree",
			text: "MAIN TREE",
			size: UDim2.fromOffset(122, 38),
			position: new UDim2(1, -140, 0.5, 0),
			anchorPoint: new Vector2(1, 0.5),
			textSize: 16,
			color: Color3.fromRGB(42, 112, 133),
			strokeColor: Color3.fromRGB(20, 52, 72),
			visible: () => selectedCategory() !== undefined,
			onClick: () => {
				selectedCategory(undefined);
				selectedNodeId(undefined);
				hoveredNodeId(undefined);
			},
		}),
		[5]: SimButton({
			name: "CloseUpgradeTree",
			text: "CLOSE",
			size: UDim2.fromOffset(110, 38),
			position: new UDim2(1, -16, 0.5, 0),
			anchorPoint: new Vector2(1, 0.5),
			textSize: 19,
			color: Color3.fromRGB(180, 61, 75),
			strokeColor: Color3.fromRGB(75, 25, 38),
			onClick: () => {
				selectedCategory(undefined);
				selectedNodeId(undefined);
				hoveredNodeId(undefined);
				UiStore.close();
			},
		}),
	});

	const categoryPicker = CategoryPicker(
		() => selectedCategory(),
		(id) => {
			selectedCategory(id);
			selectedNodeId(undefined);
			hoveredNodeId(undefined);
		},
		open,
	);

	const footer = create("Frame")({
		Name: "TreeFooter",
		AnchorPoint: new Vector2(0, 1),
		Position: new UDim2(0, 0, 1, 0),
		Size: new UDim2(1, 0, 0, FOOTER_HEIGHT),
		BackgroundColor3: Color3.fromRGB(7, 14, 28),
		BackgroundTransparency: 0.03,
		BorderSizePixel: 0,
		ZIndex: 5,
		[0]: create("UIStroke")({
			Color: Color3.fromRGB(60, 130, 166),
			Transparency: 0.72,
			Thickness: 1,
		}),
		[1]: create("TextLabel")({
			Name: "BalanceLabel",
			Size: UDim2.fromOffset(160, 18),
			Position: UDim2.fromOffset(22, 10),
			BackgroundTransparency: 1,
			Text: "AVAILABLE GEMS",
			TextColor3: Color3.fromRGB(115, 166, 195),
			TextSize: 11,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 6,
		}),
		[2]: create("TextLabel")({
			Name: "GemBalance",
			Size: UDim2.fromOffset(180, 34),
			Position: UDim2.fromOffset(20, 28),
			BackgroundTransparency: 1,
			Text: () => formatGrouped(gemsSource() ?? 0),
			TextColor3: Color3.fromRGB(111, 225, 255),
			TextSize: 27,
			FontFace: Theme.fonts.display,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 6,
		}),
		[3]: create("TextLabel")({
			Name: "RebirthLabel",
			Size: UDim2.fromOffset(160, 18),
			Position: UDim2.fromOffset(220, 10),
			BackgroundTransparency: 1,
			Text: "REBIRTHS",
			TextColor3: Color3.fromRGB(115, 166, 195),
			TextSize: 11,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 6,
		}),
		[4]: create("TextLabel")({
			Name: "RebirthBalance",
			Size: UDim2.fromOffset(180, 34),
			Position: UDim2.fromOffset(218, 28),
			BackgroundTransparency: 1,
			Text: () => formatGrouped(rebirthsSource() ?? 0),
			TextColor3: Color3.fromRGB(207, 184, 255),
			TextSize: 27,
			FontFace: Theme.fonts.display,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 6,
		}),
		[5]: create("TextLabel")({
			Name: "FooterHint",
			Size: UDim2.fromOffset(420, 28),
			Position: new UDim2(1, -22, 0.5, 0),
			AnchorPoint: new Vector2(1, 0.5),
			BackgroundTransparency: 1,
			Text: "Select a node to inspect its effect",
			TextColor3: Color3.fromRGB(113, 144, 174),
			TextSize: 13,
			FontFace: Theme.fonts.regular,
			TextXAlignment: Enum.TextXAlignment.Right,
			ZIndex: 6,
		}),
	});

	const detailPanel = create("Frame")({
		Name: "SkillDetailPanel",
		Size: new UDim2(0, 310, 0, 330),
		Position: new UDim2(1, -18, 0, HEADER_HEIGHT + 18),
		AnchorPoint: new Vector2(1, 0),
		BackgroundColor3: Color3.fromRGB(9, 17, 31),
		BackgroundTransparency: 0.035,
		BorderSizePixel: 0,
		Visible: () => selectedNodeId() !== undefined,
		ZIndex: 10,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(76, 184, 206),
			Transparency: 0.35,
			Thickness: 1.5,
		}),
		[2]: create("Frame")({
			Name: "PreviewStripe",
			Size: new UDim2(1, -16, 0, 6),
			Position: UDim2.fromOffset(8, 8),
			BackgroundColor3: Color3.fromRGB(76, 210, 221),
			BorderSizePixel: 0,
			ZIndex: 11,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		}),
		[3]: create("TextButton")({
			Name: "Close",
			Size: UDim2.fromOffset(28, 28),
			Position: new UDim2(1, -10, 0, 16),
			AnchorPoint: new Vector2(1, 0),
			BackgroundColor3: Color3.fromRGB(26, 43, 60),
			BorderSizePixel: 0,
			Text: "×",
			TextColor3: Color3.fromRGB(215, 232, 242),
			TextSize: 20,
			FontFace: Theme.fonts.bold,
			ZIndex: 12,
			Activated: () => selectedNodeId(undefined),
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		}),
		[4]: create("TextLabel")({
			Name: "NodeType",
			Size: new UDim2(1, -56, 0, 20),
			Position: UDim2.fromOffset(14, 26),
			BackgroundTransparency: 1,
			Text: () => {
				const id = selectedNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				return node ? (node.Type === "Category" ? "SPECIALIZATION PATH" : "UPGRADE NODE") : "";
			},
			TextColor3: Color3.fromRGB(115, 182, 208),
			TextSize: 11,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 12,
		}),
		[5]: create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, -28, 0, 48),
			Position: UDim2.fromOffset(14, 49),
			BackgroundTransparency: 1,
			Text: () => {
				const id = selectedNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				return node ? nodeTitle(node) : "";
			},
			TextColor3: Color3.fromRGB(240, 248, 255),
			TextSize: 22,
			FontFace: Theme.fonts.display,
			TextWrapped: true,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextYAlignment: Enum.TextYAlignment.Top,
			ZIndex: 12,
		}),
		[6]: create("TextLabel")({
			Name: "Description",
			Size: new UDim2(1, -28, 0, 76),
			Position: UDim2.fromOffset(14, 105),
			BackgroundTransparency: 1,
			Text: () => {
				const id = selectedNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				return node ? nodeDescription(node) : "";
			},
			TextColor3: Color3.fromRGB(190, 211, 230),
			TextSize: 14,
			FontFace: Theme.fonts.regular,
			TextWrapped: true,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextYAlignment: Enum.TextYAlignment.Top,
			ZIndex: 12,
		}),
		[7]: create("TextLabel")({
			Name: "Requirement",
			Size: new UDim2(1, -28, 0, 24),
			Position: UDim2.fromOffset(14, 190),
			BackgroundTransparency: 1,
			Text: () => {
				const id = selectedNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				if (!node) return "";
				const state = getNodeState(node, open);
				return state.status();
			},
			TextColor3: Color3.fromRGB(139, 197, 221),
			TextSize: 12,
			FontFace: Theme.fonts.bold,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 12,
		}),
		[8]: create("TextLabel")({
			Name: "Cost",
			Size: new UDim2(1, -28, 0, 28),
			Position: UDim2.fromOffset(14, 218),
			BackgroundTransparency: 1,
			Text: () => {
				const id = selectedNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				if (!node) return "";
				const state = getNodeState(node, open);
				return state.purchased() ? "ALREADY OWNED" : "COST  " + formatGrouped(state.cost()) + " GEMS";
			},
			TextColor3: Color3.fromRGB(117, 226, 255),
			TextSize: 17,
			FontFace: Theme.fonts.display,
			TextXAlignment: Enum.TextXAlignment.Left,
			ZIndex: 12,
		}),
		[9]: SimButton({
			name: "DetailAction",
			text: () => {
				const id = selectedNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				if (!node) return "SELECT A NODE";
				return getNodeState(node, open).actionText();
			},
			size: new UDim2(1, -28, 0, 44),
			position: new UDim2(0.5, 0, 1, -12),
			anchorPoint: new Vector2(0.5, 1),
			textSize: 20,
			color: Color3.fromRGB(42, 145, 137),
			strokeColor: Color3.fromRGB(20, 65, 73),
			disabled: () => {
				const id = selectedNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				return !node || !getNodeState(node, open).canBuy() && !(node.Type === "Category" && getNodeState(node, open).purchased());
			},
			onClick: () => {
				const id = selectedNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				if (!node) return;
				const state = getNodeState(node, open);
				if (node.Type === "Category") {
					if (state.purchased()) selectedCategory(node.Id as UpgradeCategoryId);
					else UpgradeController.unlockCategory(node.Id as UpgradeCategoryId);
				} else if (node.UpgradeId && node.Level) {
					const def = getUpgrade(node.UpgradeId);
					if (def) UpgradeController.buy(def.Name + " " + toRomanNumeral(node.Level));
				}
			},
		}),
	});

	const tooltip = create("Frame")({
		Name: "HoverTooltip",
		Size: new UDim2(0, 280, 0, 66),
		Position: UDim2.fromOffset(14, HEADER_HEIGHT + 14),
		BackgroundColor3: Color3.fromRGB(8, 18, 34),
		BackgroundTransparency: 0.08,
		BorderSizePixel: 0,
		Visible: () => hoveredNodeId() !== undefined && selectedNodeId() === undefined,
		ZIndex: 8,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 8) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(64, 154, 190),
			Transparency: 0.45,
			Thickness: 1,
		}),
		[2]: create("TextLabel")({
			Size: new UDim2(1, -16, 1, -12),
			Position: UDim2.fromOffset(8, 6),
			BackgroundTransparency: 1,
			Text: () => {
				const id = hoveredNodeId();
				const node = id ? getCurrentNodes().find((item) => item.Id === id) : undefined;
				return node ? nodeTitle(node) + "\n" + nodeDescription(node) : "";
			},
			TextColor3: Color3.fromRGB(205, 229, 244),
			TextSize: 13,
			FontFace: Theme.fonts.regular,
			TextWrapped: true,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextYAlignment: Enum.TextYAlignment.Center,
			ZIndex: 9,
		}),
	});

	let disposeMap: (() => void) | undefined;
	effect(() => {
		const isOpen = open();
		const category = selectedCategory();

		disposeMap?.();
		disposeMap = undefined;
		selectedNodeId(undefined);
		hoveredNodeId(undefined);

		if (!isOpen) return;

		currentNodes = category ? CATEGORY_UPGRADE_TREES[category] : MAIN_UPGRADE_TREE;
		const [destroyMap, map] = root(() => {
			const built = buildMap(
				currentNodes,
				open,
				(id) => {
					selectedCategory(id);
					selectedNodeId(undefined);
					hoveredNodeId(undefined);
				},
				(id) => selectedNodeId(id),
				(id) => hoveredNodeId(id),
				zoom,
				panX,
				panY,
			);
			cleanup(() => built.canvas.Destroy());
			return built;
		});

		map.canvas.Parent = viewport;
		disposeMap = destroyMap;

		const viewportSize = viewport.AbsoluteSize;
		const fallbackSize = Workspace.CurrentCamera?.ViewportSize ?? new Vector2(1280, 720);
		const width = viewportSize.X > 0 ? viewportSize.X : fallbackSize.X - SIDEBAR_WIDTH;
		const height = viewportSize.Y > 0 ? viewportSize.Y : fallbackSize.Y - HEADER_HEIGHT - FOOTER_HEIGHT;
		const firstNode = currentNodes.find((node) => !node.Parent) ?? currentNodes[0];
		const metrics = measureTree(currentNodes);
		const centerX = firstNode
			? CANVAS_PADDING + firstNode.X - metrics.minX + NODE_WIDTH / 2
			: map.width / 2;
		const centerY = firstNode
			? CANVAS_PADDING + firstNode.Y - metrics.minY + NODE_HEIGHT / 2
			: map.height / 2;
		const initialZoom = 0.8;
		zoom(initialZoom);
		panX(width / 2 - centerX * initialZoom);
		panY(height / 2 - centerY * initialZoom);
	});

	cleanup(() => {
		disposeMap?.();
		disposeMap = undefined;
	});

	let mouseDown = false;
	let panning = false;
	let dragStart = Vector2.zero;
	let lastMouse = Vector2.zero;

	const isInsideViewport = (position: Vector2) => {
		const topLeft = viewport.AbsolutePosition;
		const size = viewport.AbsoluteSize;
		return (
			position.X >= topLeft.X &&
			position.X <= topLeft.X + size.X &&
			position.Y >= topLeft.Y &&
			position.Y <= topLeft.Y + size.Y
		);
	};

	const inputBegan = UserInputService.InputBegan.Connect((input) => {
		if (!open() || input.UserInputType !== Enum.UserInputType.MouseButton1) return;
		const mouse = UserInputService.GetMouseLocation();
		if (!isInsideViewport(mouse)) return;
		mouseDown = true;
		panning = false;
		dragStart = mouse;
		lastMouse = mouse;
	});
	const inputChanged = UserInputService.InputChanged.Connect((input) => {
		if (!open()) return;

		if (input.UserInputType === Enum.UserInputType.MouseWheel) {
			const mouse = UserInputService.GetMouseLocation();
			if (!isInsideViewport(mouse)) return;

			const oldZoom = zoom();
			const newZoom = math.clamp(oldZoom * (1 + input.Position.Z * 0.12), MIN_ZOOM, MAX_ZOOM);
			if (newZoom === oldZoom) return;

			const viewportPosition = viewport.AbsolutePosition;
			const localMouse = mouse.sub(viewportPosition);
			const canvasX = (localMouse.X - panX()) / oldZoom;
			const canvasY = (localMouse.Y - panY()) / oldZoom;
			zoom(newZoom);
			panX(localMouse.X - canvasX * newZoom);
			panY(localMouse.Y - canvasY * newZoom);
			return;
		}

		if (input.UserInputType === Enum.UserInputType.MouseMovement && mouseDown) {
			const mouse = UserInputService.GetMouseLocation();
			if (!panning && mouse.sub(dragStart).Magnitude >= 4) {
				panning = true;
				lastMouse = dragStart;
			}
			if (!panning) return;

			const delta = mouse.sub(lastMouse);
			lastMouse = mouse;
			panX(panX() + delta.X);
			panY(panY() + delta.Y);
		}
	});
	const inputEnded = UserInputService.InputEnded.Connect((input) => {
		if (input.UserInputType === Enum.UserInputType.MouseButton1) {
			mouseDown = false;
			panning = false;
		}
	});
	const focusReleased = UserInputService.WindowFocusReleased.Connect(() => {
		mouseDown = false;
		panning = false;
	});

	cleanup(() => {
		inputBegan.Disconnect();
		inputChanged.Disconnect();
		inputEnded.Disconnect();
		focusReleased.Disconnect();
		mouseDown = false;
		panning = false;
	});

	const background = create("Frame")({
		Name: "ConstellationBackground",
		Size: UDim2.fromScale(1, 1),
		BackgroundColor3: Color3.fromRGB(4, 9, 23),
		BorderSizePixel: 0,
		ZIndex: 0,
		[0]: create("UIGradient")({
			Rotation: 115,
			Color: new ColorSequence([
				new ColorSequenceKeypoint(0, Color3.fromRGB(13, 34, 61)),
				new ColorSequenceKeypoint(0.5, Color3.fromRGB(7, 16, 35)),
				new ColorSequenceKeypoint(1, Color3.fromRGB(3, 7, 19)),
			]),
		}),
	});

	return create("Frame")({
		Name: "UpgradesPanel",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		Visible: open,
		ZIndex: 20,
		[0]: background,
		[1]: viewport,
		[2]: categoryPicker,
		[3]: titleBar,
		[4]: footer,
		[5]: detailPanel,
		[6]: tooltip,
	});
}
