import { Workspace } from "@rbxts/services";
import { create, mount } from "@rbxts/vide";
import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import { LEADERBOARDS, LEADERBOARD_KEYS } from "shared/config/Leaderboards";
import type { LeaderboardKey } from "shared/config/Leaderboards";
import type { LeaderboardEntry, LeaderboardSnapshot } from "shared/network/Events";

const DEFINITIONS = LEADERBOARDS;

const entriesByBoard = new Map<LeaderboardKey, LeaderboardEntry[]>();
const mountedBoards = new Map<LeaderboardKey, () => void>();
let lifecycle = new Connector();

function createBoardUi(key: LeaderboardKey, entries: LeaderboardEntry[]) {
	const definition = DEFINITIONS[key];
	const rowChildren: Record<number, Instance> = {
		[0]: create("UIListLayout")({
			Padding: new UDim(0, 5),
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
	};
	for (let i = 0; i < entries.size(); i++) {
		const entry = entries[i];
		rowChildren[i + 1] = create("Frame")({
			Name: "Entry" + (i + 1),
			LayoutOrder: i + 1,
			Size: new UDim2(1, 0, 0, 43),
			BackgroundColor3: i < 3 ? Color3.fromRGB(42, 47, 67) : Color3.fromRGB(29, 33, 48),
			BorderSizePixel: 0,
			[0]: create("TextLabel")({
				Name: "Rank",
				Size: UDim2.fromScale(0.13, 1),
				BackgroundTransparency: 1,
				Font: Enum.Font.GothamBold,
				Text: tostring(i + 1),
				TextColor3: i === 0 ? Color3.fromRGB(255, 215, 90) : Color3.fromRGB(220, 225, 240),
				TextScaled: true,
			}),
			[1]: create("TextLabel")({
				Name: "Username",
				Position: UDim2.fromScale(0.14, 0),
				Size: UDim2.fromScale(0.53, 1),
				BackgroundTransparency: 1,
				Font: Enum.Font.GothamBold,
				Text: entry.Name,
				TextColor3: Color3.fromRGB(245, 247, 255),
				TextXAlignment: Enum.TextXAlignment.Left,
				TextTruncate: Enum.TextTruncate.AtEnd,
				TextScaled: true,
			}),
			[2]: create("TextLabel")({
				Name: "Value",
				Position: UDim2.fromScale(0.68, 0),
				Size: UDim2.fromScale(0.31, 1),
				BackgroundTransparency: 1,
				Font: Enum.Font.GothamBold,
				Text: entry.Value,
				TextColor3: definition.Color,
				TextXAlignment: Enum.TextXAlignment.Right,
				TextScaled: true,
			}),
		});
	}

	return create("SurfaceGui")({
		Name: "LeaderboardSurface",
		Face: Enum.NormalId.Front,
		CanvasSize: new Vector2(900, 675),
		LightInfluence: 0,
		AlwaysOnTop: false,
		[0]: create("Frame")({
			Name: "Root",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: Color3.fromRGB(19, 22, 34),
			BorderSizePixel: 0,
			[0]: create("TextLabel")({
				Name: "Title",
				Size: new UDim2(1, -32, 0, 100),
				Position: UDim2.fromOffset(16, 10),
				BackgroundTransparency: 1,
				Font: Enum.Font.GothamBlack,
				Text: definition.Title,
				TextColor3: definition.Color,
				TextScaled: true,
			}),
			[1]: create("TextLabel")({
				Name: "Subtitle",
				Size: new UDim2(1, -32, 0, 36),
				Position: UDim2.fromOffset(16, 102),
				BackgroundTransparency: 1,
				Font: Enum.Font.GothamMedium,
				Text: "GLOBAL TOP 100",
				TextColor3: Color3.fromRGB(170, 180, 200),
				TextScaled: true,
			}),
			[2]: create("ScrollingFrame")({
				Name: "Rows",
				Size: new UDim2(1, -36, 1, -160),
				Position: UDim2.fromOffset(18, 145),
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				ScrollBarThickness: 8,
				ScrollBarImageColor3: Color3.fromRGB(120, 130, 180),
				CanvasSize: UDim2.fromScale(0, 0),
				AutomaticCanvasSize: Enum.AutomaticSize.Y,
				ScrollingDirection: Enum.ScrollingDirection.Y,
				...rowChildren,
			}),
		}),
	});
}

function clearBoardSurfaces(part: BasePart) {
	// Board parts are dedicated to this display. Remove stale surfaces left by
	// previous UI mounts or Studio hot reloads before attaching the new one.
	for (const child of part.GetChildren()) {
		if (child.IsA("SurfaceGui")) child.Destroy();
	}
}

function renderBoard(key: LeaderboardKey, entries: LeaderboardEntry[]) {
	entriesByBoard.set(key, entries);
	const folder = Workspace.FindFirstChild("GlobalLeaderboards");
	const part = folder?.FindFirstChild(key);
	if (!part || !part.IsA("BasePart")) return;

	mountedBoards.get(key)?.();
	mountedBoards.delete(key);
	clearBoardSurfaces(part);
	const unmount = mount(() => createBoardUi(key, entries), part);
	mountedBoards.set(key, unmount);
}

function renderSnapshot(snapshot: LeaderboardSnapshot) {
	for (const key of LEADERBOARD_KEYS) {
		renderBoard(key, snapshot[key] ?? []);
	}
}

export const LeaderboardsController: ServiceModule = {
	Id: "LeaderboardsController",

	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		lifecycle.own(Network.onClient("LeaderboardsUpdate", (key, entries) => renderBoard(key, entries)));
	},

	Start() {
		const folder = Workspace.WaitForChild("GlobalLeaderboards", 30) as Folder | undefined;
		if (!folder) return;
		const [ok, snapshot] = pcall(() => Network.invokeServer("GetLeaderboards"));
		if (ok && snapshot) renderSnapshot(snapshot);
		for (const key of ["TotalClicks", "TotalGems", "Rebirths", "OpenedEggs", "Playtime"] as const) {
			const part = folder.WaitForChild(key, 30);
			const entries = entriesByBoard.get(key);
			if (part && part.IsA("BasePart") && entries && !mountedBoards.has(key)) {
				renderBoard(key, entries);
			}
		}
	},

	Destroy() {
		lifecycle.dispose();
		lifecycle = new Connector();
		for (const [key, unmount] of mountedBoards) {
			unmount();
			const folder = Workspace.FindFirstChild("GlobalLeaderboards");
			const part = folder?.FindFirstChild(key);
			if (part && part.IsA("BasePart")) clearBoardSurfaces(part);
		}
		mountedBoards.clear();
		entriesByBoard.clear();
	},
};
