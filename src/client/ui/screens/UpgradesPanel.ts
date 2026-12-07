import { cleanup, create, effect, root, source, spring } from "@rbxts/vide";
import { UserInputService } from "@rbxts/services";
import { UpgradeController } from "client/controllers/UpgradeController";
import { SimButton } from "client/ui/components/SimButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { Assets } from "client/ui/theme/Assets";
import { getUpgrade, UpgradeDef, upgradeCost } from "shared/config/Upgrades";
import {
	CATEGORY_UPGRADE_TREES,
	categoryUpgradeKey,
	getUpgradeCategory,
	getUpgradeNode,
	MAIN_UPGRADE_TREE,
	toRomanNumeral,
	UpgradeCategoryId,
	UpgradeTreeNode,
} from "shared/config/UpgradeTree";
import { formatGrouped } from "shared/utils/FormatNumber";

const NODE_SIZE = 190;
const DIAMOND_SIZE = 66;
const CANVAS_PADDING = 220;
const RADIAL_LEVEL_SPACING = 235;
const HEADER_HEIGHT = 58;
const MIN_ZOOM = 0.12;
const MAX_ZOOM = 2.4;

interface CanvasMetrics {
	width: number;
	height: number;
	minX: number;
	minY: number;
}

function calculateRadialPositions(nodes: readonly UpgradeTreeNode[]): Map<string, Vector2> {
	const childrenByParent = new Map<string, UpgradeTreeNode[]>();
	const roots: UpgradeTreeNode[] = [];

	for (const node of nodes) {
		if (!node.Parent) {
			roots.push(node);
			continue;
		}
		let children = childrenByParent.get(node.Parent);
		if (!children) {
			children = [];
			childrenByParent.set(node.Parent, children);
		}
		children.push(node);
	}

	const positions = new Map<string, Vector2>();
	const place = (node: UpgradeTreeNode, depth: number, startAngle: number, endAngle: number) => {
		const angle = (startAngle + endAngle) / 2;
		positions.set(
			node.Id,
			depth === 0
				? Vector2.zero
				: new Vector2(
						math.cos(angle) * depth * RADIAL_LEVEL_SPACING,
						math.sin(angle) * depth * RADIAL_LEVEL_SPACING,
					),
		);

		const children = childrenByParent.get(node.Id) ?? [];
		if (children.size() === 0) return;
		const sectorSize = (endAngle - startAngle) / children.size();
		for (let index = 0; index < children.size(); index++) {
			place(children[index], depth + 1, startAngle + sectorSize * index, startAngle + sectorSize * (index + 1));
		}
	};

	if (roots.size() === 1) {
		place(roots[0], 0, -math.pi / 2, (3 * math.pi) / 2);
	} else if (roots.size() > 1) {
		const sectorSize = (2 * math.pi) / roots.size();
		for (let index = 0; index < roots.size(); index++) {
			const angle = -math.pi / 2 + sectorSize * (index + 0.5);
			const root = roots[index];
			positions.set(
				root.Id,
				new Vector2(math.cos(angle) * RADIAL_LEVEL_SPACING, math.sin(angle) * RADIAL_LEVEL_SPACING),
			);
			const children = childrenByParent.get(root.Id) ?? [];
			const childSector = sectorSize / math.max(children.size(), 1);
			for (let childIndex = 0; childIndex < children.size(); childIndex++) {
				place(
					children[childIndex],
					2,
					angle - sectorSize / 2 + childSector * childIndex,
					angle - sectorSize / 2 + childSector * (childIndex + 1),
				);
			}
		}
	}

	return positions;
}

function measureRadialTree(positions: Map<string, Vector2>): CanvasMetrics {
	let minX = 0;
	let minY = 0;
	let maxX = 0;
	let maxY = 0;
	positions.forEach((position) => {
		minX = math.min(minX, position.X - NODE_SIZE / 2);
		minY = math.min(minY, position.Y - NODE_SIZE / 2);
		maxX = math.max(maxX, position.X + NODE_SIZE / 2);
		maxY = math.max(maxY, position.Y + NODE_SIZE / 2);
	});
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

function UpgradeNodeCard(
	node: UpgradeTreeNode,
	position: Vector2,
	index: number,
	active: () => boolean,
	selectNode: (id: string) => void,
	setHoveredNode: (id: string | undefined) => void,
) {
	const state = getNodeState(node, active);
	const appearTarget = source(0);
	const [appearScale] = spring(appearTarget, 0.18, 0.7);
	const revealTarget = source(18);
	const [revealY] = spring(revealTarget, 0.18, 0.68);
	let alive = true;
	let hasAppeared = false;

	cleanup(() => {
		alive = false;
	});

	effect(() => {
		if (!state.visible() || hasAppeared) return;
		hasAppeared = true;
		task.delay(math.min(index, 12) * 0.045, () => {
			if (!alive || !state.visible()) return;
			appearTarget(1);
			revealTarget(0);
		});
	});

	const palette: Record<string, { icon: string }> = {
		ClickPower: { icon: Assets.clickButton },
		AutoClicker: { icon: Assets.clock },
		GemBoost: { icon: Assets.gem },
		RebirthSlots: { icon: Assets.rebirth },
		CritChance: { icon: Assets.crit },
		CritPower: { icon: Assets.dice },
		ComboPower: { icon: Assets.hearth },
		ComboKeeper: { icon: Assets.clock },
		ComboSpeed: { icon: Assets.clickButton },
		GemFinder: { icon: Assets.gem },
	};
	const paletteEntry = node.UpgradeId ? palette[node.UpgradeId] : undefined;
	const iconImage = paletteEntry?.icon ?? Assets.upgrades;

	return create("Frame")({
		Name: node.Id,
		Size: UDim2.fromOffset(NODE_SIZE, NODE_SIZE),
		Position: () => UDim2.fromOffset(position.X, position.Y + revealY()),
		BackgroundTransparency: 1,
		Visible: state.visible,
		ZIndex: 2,
		[0]: create("UIScale")({ Scale: appearScale }),
		[1]: create("Frame")({
			Name: "Diamond",
			Size: UDim2.fromOffset(DIAMOND_SIZE, DIAMOND_SIZE),
			Position: UDim2.fromOffset((NODE_SIZE - DIAMOND_SIZE) / 2, 4),
			Rotation: 45,
			BackgroundColor3: Color3.fromRGB(27, 27, 29),
			BorderSizePixel: 0,
			ZIndex: 2,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 6) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(76, 76, 79),
				Thickness: 1.5,
				Transparency: 0.08,
			}),
		}),
		[2]: create("ImageLabel")({
			Name: "UpgradeIcon",
			Size: UDim2.fromOffset(36, 36),
			Position: UDim2.fromOffset((NODE_SIZE - 36) / 2, 19),
			BackgroundTransparency: 1,
			Image: iconImage,
			ScaleType: Enum.ScaleType.Fit,
			ImageColor3: Color3.fromRGB(235, 235, 235),
			ZIndex: 3,
		}),
		[3]: create("TextLabel")({
			Name: "OwnedStatus",
			Size: UDim2.fromOffset(NODE_SIZE - 8, 18),
			Position: UDim2.fromOffset(4, 78),
			BackgroundTransparency: 1,
			Text: () => state.purchased() ? "OWNED" : state.lockedByRebirth() || !state.parentPurchased() ? "LOCKED" : "AVAILABLE",
			TextColor3: () => state.purchased() ? Color3.fromRGB(185, 185, 185) : Color3.fromRGB(145, 145, 145),
			TextSize: 11,
			FontFace: Theme.fonts.bold,
			ZIndex: 3,
		}),
		[4]: create("TextLabel")({
			Name: "UpgradeName",
			Size: UDim2.fromOffset(NODE_SIZE, 30),
			Position: UDim2.fromOffset(0, 96),
			BackgroundTransparency: 1,
			Text: nodeTitle(node),
			TextColor3: Color3.fromRGB(225, 225, 225),
			TextSize: 13,
			FontFace: Theme.fonts.bold,
			TextWrapped: true,
			ZIndex: 3,
		}),
		[5]: create("Frame")({
			Name: "GemCost",
			Size: UDim2.fromOffset(NODE_SIZE, 24),
			Position: UDim2.fromOffset(0, 128),
			BackgroundTransparency: 1,
			ZIndex: 3,
			[0]: create("ImageLabel")({
				Size: UDim2.fromOffset(17, 17),
				Position: UDim2.fromOffset(43, 3),
				BackgroundTransparency: 1,
				Image: Assets.gem,
				ScaleType: Enum.ScaleType.Fit,
				ZIndex: 4,
			}),
			[1]: create("TextLabel")({
				Size: UDim2.fromOffset(88, 22),
				Position: UDim2.fromOffset(64, 1),
				BackgroundTransparency: 1,
				Text: () => state.purchased() ? "OWNED" : formatGrouped(state.cost()),
				TextColor3: Color3.fromRGB(205, 205, 205),
				TextSize: 13,
				FontFace: Theme.fonts.bold,
				TextXAlignment: Enum.TextXAlignment.Left,
				ZIndex: 4,
			}),
		}),
		[6]: create("TextButton")({
			Name: "Select",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Text: "",
			AutoButtonColor: false,
			ZIndex: 5,
			Activated: () => selectNode(node.Id),
			MouseEnter: () => setHoveredNode(node.Id),
			MouseLeave: () => setHoveredNode(undefined),
		}),
	});
}

function UpgradeNodeCard(
	node: UpgradeTreeNode,
	position: Vector2,
	index: number,
	active: () => boolean,
	selectNode: (id: string) => void,
	setHoveredNode: (id: string | undefined) => void,
) {
	const state = getNodeState(node, active);
	const appearTarget = source(0);
	const [appearScale] = spring(appearTarget, 0.18, 0.7);
	const revealTarget = source(18);
	const [revealY] = spring(revealTarget, 0.18, 0.68);
	let alive = true;
	let hasAppeared = false;

	cleanup(() => {
		alive = false;
	});

	effect(() => {
		if (!state.visible() || hasAppeared) return;
		hasAppeared = true;
		task.delay(math.min(index, 12) * 0.045, () => {
			if (!alive || !state.visible()) return;
			appearTarget(1);
			revealTarget(0);
		});
	});

	const purchased = state.purchased;
	const upgradeId = node.UpgradeId;
	const palette: Record<string, { fill: Color3; stroke: Color3; icon: string }> = {
		ClickPower: { fill: Color3.fromRGB(48, 91, 194), stroke: Color3.fromRGB(112, 165, 255), icon: Assets.clickButton },
		AutoClicker: { fill: Color3.fromRGB(25, 137, 117), stroke: Color3.fromRGB(100, 232, 194), icon: Assets.clock },
		GemBoost: { fill: Color3.fromRGB(25, 116, 153), stroke: Color3.fromRGB(100, 218, 255), icon: Assets.gem },
		RebirthSlots: { fill: Color3.fromRGB(125, 72, 177), stroke: Color3.fromRGB(205, 151, 255), icon: Assets.rebirth },
		CritChance: { fill: Color3.fromRGB(174, 83, 48), stroke: Color3.fromRGB(255, 167, 112), icon: Assets.crit },
		CritPower: { fill: Color3.fromRGB(178, 54, 82), stroke: Color3.fromRGB(255, 133, 160), icon: Assets.dice },
		ComboPower: { fill: Color3.fromRGB(164, 105, 36), stroke: Color3.fromRGB(255, 202, 112), icon: Assets.hearth },
		ComboKeeper: { fill: Color3.fromRGB(44, 132, 92), stroke: Color3.fromRGB(128, 235, 167), icon: Assets.clock },
		ComboSpeed: { fill: Color3.fromRGB(53, 112, 172), stroke: Color3.fromRGB(126, 194, 255), icon: Assets.clickButton },
		GemFinder: { fill: Color3.fromRGB(25, 143, 151), stroke: Color3.fromRGB(111, 245, 231), icon: Assets.gem },
	};
	const categoryPalette = { fill: Color3.fromRGB(105, 83, 166), stroke: Color3.fromRGB(190, 164, 255), icon: Assets.upgrades };
	const paletteEntry = upgradeId ? palette[upgradeId] : categoryPalette;
	const iconImage = paletteEntry.icon;

	return create("Frame")({
		Name: node.Id,
		Size: UDim2.fromOffset(NODE_SIZE, NODE_SIZE),
		Position: () => UDim2.fromOffset(position.X, position.Y + revealY()),
		BackgroundTransparency: 1,
		Visible: state.visible,
		ZIndex: 2,
		[0]: create("UIScale")({ Scale: appearScale }),
		[1]: create("Frame")({
			Name: "Diamond",
			Size: UDim2.fromOffset(DIAMOND_SIZE, DIAMOND_SIZE),
			Position: UDim2.fromOffset((NODE_SIZE - DIAMOND_SIZE) / 2, (NODE_SIZE - DIAMOND_SIZE) / 2),
			Rotation: 45,
			BackgroundColor3: cardColor,
			BorderSizePixel: 0,
			ZIndex: 2,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 7) }),
			[1]: create("UIStroke")({
				Color: strokeColor,
				Thickness: 2.5,
				Transparency: () => (purchased() ? 0.02 : 0.16),
			}),
			[2]: create("UIGradient")({
				Rotation: 90,
				Color: new ColorSequence(
					Color3.fromRGB(255, 255, 255),
					Color3.fromRGB(135, 175, 210),
				),
				Transparency: new NumberSequence([
					new NumberSequenceKeypoint(0, 0.82),
					new NumberSequenceKeypoint(1, 0.97),
				]),
			}),
		}),
		[2]: create("ImageLabel")({
			Name: "UpgradeIcon",
			Size: UDim2.fromOffset(46, 46),
			Position: UDim2.fromOffset((NODE_SIZE - 46) / 2, (NODE_SIZE - 46) / 2),
			BackgroundTransparency: 1,
			Image: iconImage,
			ScaleType: Enum.ScaleType.Fit,
			ImageColor3: Color3.fromRGB(255, 255, 255),
			ZIndex: 3,
		}),
		[3]: create("TextButton")({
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
	});
}

function buildMap(
	nodes: readonly UpgradeTreeNode[],
	active: () => boolean,
	selectNode: (id: string) => void,
	setHoveredNode: (id: string | undefined) => void,
	zoom: () => number,
	panX: () => number,
	panY: () => number,
) {
	const positions = calculateRadialPositions(nodes);
	const metrics = measureRadialTree(positions);
	const children: Record<number, Instance> = {
		[0]: create("UIScale")({ Scale: zoom }),
	};

	let nodeIndex = 100;
	for (const node of nodes) {
		const center = positions.get(node.Id) ?? Vector2.zero;
		const x = CANVAS_PADDING + center.X - metrics.minX - NODE_SIZE / 2;
		const y = CANVAS_PADDING + center.Y - metrics.minY - NODE_SIZE / 2;
		children[nodeIndex] = UpgradeNodeCard(
			node,
			new Vector2(x, y),
			nodeIndex - 100,
			active,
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

	const rootNode = nodes.find((node) => !node.Parent);
	const rootPosition = rootNode ? positions.get(rootNode.Id) ?? Vector2.zero : Vector2.zero;
	return {
		canvas,
		width: metrics.width,
		height: metrics.height,
		rootX: CANVAS_PADDING + rootPosition.X - metrics.minX,
		rootY: CANVAS_PADDING + rootPosition.Y - metrics.minY,
	};
}

export function UpgradesPanel() {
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

	const viewportChildren: Record<number, Instance> = {};

	const viewport = create("Frame")({
		Name: "TreeViewport",
		Size: new UDim2(1, 0, 1, -HEADER_HEIGHT),
		Position: UDim2.fromOffset(0, HEADER_HEIGHT),
		BackgroundColor3: Color3.fromRGB(18, 18, 19),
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
		BackgroundColor3: Color3.fromRGB(22, 22, 23),
		BackgroundTransparency: 0.04,
		BorderSizePixel: 0,
		ZIndex: 5,
		[0]: create("UIStroke")({
			Color: Color3.fromRGB(63, 63, 65),
			Transparency: 0.75,
			Thickness: 1,
		}),
		[1]: SimButton({
			name: "Back",
			text: "BACK",
			size: UDim2.fromOffset(104, 38),
			position: UDim2.fromOffset(16, 10),
			textSize: 17,
			color: Color3.fromRGB(42, 112, 133),
			strokeColor: Color3.fromRGB(20, 52, 72),
			visible: () => selectedCategory() !== undefined,
			onClick: () => {
				selectedCategory(undefined);
				selectedNodeId(undefined);
				hoveredNodeId(undefined);
			},
		}),
		[2]: create("ImageLabel")({
			Name: "GemIcon",
			Size: UDim2.fromOffset(26, 26),
			Position: new UDim2(1, -282, 0.5, 0),
			AnchorPoint: new Vector2(1, 0.5),
			BackgroundTransparency: 1,
			Image: Assets.gem,
			ScaleType: Enum.ScaleType.Fit,
			ZIndex: 6,
		}),
		[3]: create("TextLabel")({
			Name: "GemBalance",
			Size: UDim2.fromOffset(150, 36),
			Position: new UDim2(1, -246, 0.5, 0),
			AnchorPoint: new Vector2(1, 0.5),
			BackgroundTransparency: 1,
			Text: () => formatGrouped(gemsSource() ?? 0),
			TextColor3: Color3.fromRGB(225, 225, 225),
			TextSize: 22,
			FontFace: Theme.fonts.display,
			TextXAlignment: Enum.TextXAlignment.Right,
			ZIndex: 6,
		}),
		[4]: SimButton({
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

	const detailPanel = create("Frame")({
		Name: "SkillDetailPanel",
		Size: new UDim2(0.34, -24, 0.82, 0),
		Position: new UDim2(1, -16, 0.5, HEADER_HEIGHT / 2),
		AnchorPoint: new Vector2(1, 0.5),
		BackgroundColor3: Color3.fromRGB(25, 25, 26),
		BackgroundTransparency: 0.035,
		BorderSizePixel: 0,
		Visible: () => selectedNodeId() !== undefined,
		ZIndex: 10,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(78, 78, 80),
			Transparency: 0.35,
			Thickness: 1.5,
		}),

		[3]: create("TextButton")({
			Name: "Close",
			Size: UDim2.fromOffset(28, 28),
			Position: new UDim2(1, -10, 0, 16),
			AnchorPoint: new Vector2(1, 0),
			BackgroundColor3: Color3.fromRGB(48, 48, 50),
			BorderSizePixel: 0,
			Text: "×",
			TextColor3: Color3.fromRGB(225, 225, 225),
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
			TextColor3: Color3.fromRGB(170, 170, 172),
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
			TextColor3: Color3.fromRGB(238, 238, 238),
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
			TextColor3: Color3.fromRGB(195, 195, 197),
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
			TextColor3: Color3.fromRGB(170, 170, 172),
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
			TextColor3: Color3.fromRGB(220, 220, 220),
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
			color: Color3.fromRGB(75, 75, 77),
			strokeColor: Color3.fromRGB(34, 34, 36),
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
		const fallbackSize = new Vector2(1280, 720);
		const width = viewportSize.X > 0 ? viewportSize.X : fallbackSize.X;
		const height = viewportSize.Y > 0 ? viewportSize.Y : fallbackSize.Y - HEADER_HEIGHT;
		const initialZoom = 0.9;
		zoom(initialZoom);
		panX(width / 2 - map.rootX * initialZoom);
		panY(height / 2 - map.rootY * initialZoom);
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
		BackgroundColor3: Color3.fromRGB(16, 16, 17),
		BorderSizePixel: 0,
		ZIndex: 0,
		[0]: create("UIGradient")({
			Rotation: 115,
			Color: new ColorSequence([
				new ColorSequenceKeypoint(0, Color3.fromRGB(28, 28, 29)),
				new ColorSequenceKeypoint(0.5, Color3.fromRGB(20, 20, 21)),
				new ColorSequenceKeypoint(1, Color3.fromRGB(14, 14, 15)),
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
		[2]: titleBar,
		[4]: detailPanel,
	});
}
