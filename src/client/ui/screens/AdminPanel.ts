import { cleanup, create, source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { AdminPlayerInfo, AdminResult, AdminStat } from "shared/network/Events";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { Price } from "client/ui/components/Price";
import { Assets } from "client/ui/theme/Assets";
import { formatCompact } from "shared/utils/FormatNumber";
import { BigNum } from "shared/utils/BigNum";
import { NUMBER_SUFFIXES } from "shared/utils/NumberSuffixes";

const MAX_VISIBLE_PLAYERS = 100;
const COLOR_OK = Color3.fromRGB(110, 235, 130);
const COLOR_ERROR = Color3.fromRGB(255, 110, 110);

function parseAdminValue(raw: string): number | undefined {
	const [withoutCommas] = string.gsub(string.lower(raw), ",", "");
	const [normalized] = string.gsub(withoutCommas, "%s", "");
	if (normalized.size() === 0) return undefined;
	const parts = string.match(normalized, "^([%+%-]?[%d%.]+)([a-z]*)$");
	const numericPart = parts[0];
	const suffix = parts[1] ?? "";
	if (numericPart === undefined || tonumber(numericPart) === undefined) return undefined;
	let validSuffix = suffix === "";
	for (const knownSuffix of NUMBER_SUFFIXES) {
		if (knownSuffix === suffix) validSuffix = true;
	}
	if (!validSuffix) return undefined;
	const parsed = BigNum.from(normalized);
	if (!parsed.isFinite()) return undefined;
	const value = parsed.toNumber();
	if (value !== value || value < 0 || value > 9_000_000_000_000_000 || math.floor(value) !== value) return undefined;
	return value;
}

export function AdminPanel() {
	const open = UiStore.isOpen("admin");
	const status = source("Select a player to manage.");
	const statusColor = source(COLOR_OK);
	const selectedLabel = source("No player selected");
	const dropdownVisible = source(false);
	const statDisplay = {
		Clicks: source("0"),
		Rebirths: source("0"),
		Gems: source("0"),
	};
	const updateStatDisplay = (entry: AdminPlayerInfo) => {
		statDisplay.Clicks(formatCompact(entry.Clicks));
		statDisplay.Rebirths(formatCompact(entry.Rebirths));
		statDisplay.Gems(formatCompact(entry.Gems));
	};
	const playerEntries: AdminPlayerInfo[] = [];
	const setRowLabels: Array<(value: string) => void> = [];
	const setRowVisibility: Array<(value: boolean) => void> = [];
	let selectedUserId: number | undefined;
	let selectedUsername: string | undefined;
	const searchBox = create("TextBox")({
		Name: "GlobalPlayerSearch", Size: new UDim2(1, 0, 0, 42), Position: UDim2.fromOffset(0, 38),
		BackgroundColor3: Color3.fromRGB(22, 25, 45), BorderSizePixel: 0, Text: "",
		PlaceholderText: "Search players across all servers...", PlaceholderColor3: Color3.fromRGB(130, 135, 165),
		TextColor3: Color3.fromRGB(255, 255, 255), TextSize: 19, FontFace: Theme.fonts.bold, ClearTextOnFocus: false,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(12, 14, 28), Thickness: 3 }),
	});
	let loading = false;
	let resettingUserId: number | undefined;

	const clicksBox = create("TextBox")({
		Name: "ClicksInput", Size: UDim2.fromOffset(170, 48), Position: UDim2.fromOffset(0, 64),
		BackgroundColor3: Color3.fromRGB(22, 25, 45), Text: "", PlaceholderText: "New value",
		PlaceholderColor3: Color3.fromRGB(130, 135, 165), TextColor3: Color3.fromRGB(255, 255, 255),
		TextSize: 24, FontFace: Theme.fonts.display, ClearTextOnFocus: false,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(12, 14, 28), Thickness: 3 }),
	});
	const rebirthsBox = create("TextBox")({
		Name: "RebirthsInput", Size: UDim2.fromOffset(170, 48), Position: UDim2.fromOffset(0, 64),
		BackgroundColor3: Color3.fromRGB(22, 25, 45), Text: "", PlaceholderText: "New value",
		PlaceholderColor3: Color3.fromRGB(130, 135, 165), TextColor3: Color3.fromRGB(255, 255, 255),
		TextSize: 24, FontFace: Theme.fonts.display, ClearTextOnFocus: false,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(12, 14, 28), Thickness: 3 }),
	});
	const gemsBox = create("TextBox")({
		Name: "GemsInput", Size: UDim2.fromOffset(170, 48), Position: UDim2.fromOffset(0, 64),
		BackgroundColor3: Color3.fromRGB(22, 25, 45), Text: "", PlaceholderText: "New value",
		PlaceholderColor3: Color3.fromRGB(130, 135, 165), TextColor3: Color3.fromRGB(255, 255, 255),
		TextSize: 24, FontFace: Theme.fonts.display, ClearTextOnFocus: false,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(12, 14, 28), Thickness: 3 }),
	});

	const setStatus = (message: string, success: boolean) => {
		status(message);
		statusColor(success ? COLOR_OK : COLOR_ERROR);
	};

	const refreshPlayers = () => {
		if (loading) return;
		const [query] = string.gsub(searchBox.Text.lower(), "^%s*(.-)%s*$", "%1");
		loading = true;
		dropdownVisible(true);
		for (const setVisible of setRowVisibility) setVisible(false);
		playerEntries.clear();
		status(query.size() === 0 ? "Loading players on this server..." : "Checking this server first...");
		statusColor(Color3.fromRGB(255, 220, 120));
		task.spawn(() => {
			const [requestOk, result] = pcall(() => Network.invokeServer("SearchAdminPlayers", query));
			playerEntries.clear();
			if (!requestOk || result === undefined) {
				setStatus("Global search is unavailable. Try again shortly.", false);
				for (const setVisible of setRowVisibility) setVisible(false);
				loading = false;
				const [latestQuery] = string.gsub(searchBox.Text.lower(), "^%s*(.-)%s*$", "%1");
				if (latestQuery !== query) refreshPlayers();
				return;
			}
			const [latestQueryBeforeRender] = string.gsub(searchBox.Text.lower(), "^%s*(.-)%s*$", "%1");
			if (latestQueryBeforeRender !== query) {
				loading = false;
				refreshPlayers();
				return;
			}
			for (const player of result) playerEntries.push(player);
			for (let i = 0; i < MAX_VISIBLE_PLAYERS; i++) {
				const entry = playerEntries[i];
				setRowLabels[i](entry ? entry.DisplayName + " (@" + entry.Name + ")  ·  " + entry.Role : "");
				setRowVisibility[i](entry !== undefined);
			}
			if (selectedUserId !== undefined) {
				const selected = playerEntries.find((entry) => entry.UserId === selectedUserId);
				if (selected) {
					selectedLabel(selected.DisplayName + " (@" + selected.Name + ")  ·  " + selected.Role);
					updateStatDisplay(selected);
					clicksBox.Text = tostring(selected.Clicks);
					rebirthsBox.Text = tostring(selected.Rebirths);
					gemsBox.Text = tostring(selected.Gems);
				} else {
					// Keep the selected target while the dropdown is filtered by another query.
				}
			}
			if (result.size() === 0) {
				setStatus(query.size() === 0 ? "No players are available on this server." : "No matching online players found.", true);
			} else if (query.size() === 0) {
				setStatus(result.size() + " player(s) on this server.", true);
			} else if (result.some((entry) => entry.MatchRank !== undefined && entry.MatchRank < 100)) {
				setStatus(result.size() + " matching player(s) on this server.", true);
			} else {
				setStatus(result.size() + " matching player(s) found on other servers.", true);
			}
			loading = false;
			const [latestQuery] = string.gsub(searchBox.Text.lower(), "^%s*(.-)%s*$", "%1");
			if (latestQuery !== query) refreshPlayers();
		});
	};
	const selectPlayer = (entry: AdminPlayerInfo | undefined) => {
		if (!entry) return;
		selectedUserId = entry.UserId;
		selectedUsername = entry.Name;
		selectedLabel(entry.DisplayName + " (@" + entry.Name + ")  ·  " + entry.Role);
		updateStatDisplay(entry);
		clicksBox.Text = tostring(entry.Clicks);
		rebirthsBox.Text = tostring(entry.Rebirths);
		gemsBox.Text = tostring(entry.Gems);
		resettingUserId = undefined;
		setStatus(`Selected ${entry.Name}.`, true);
	};

	const setStat = (stat: AdminStat, box: TextBox) => {
		const targetUserId = selectedUserId;
		if (targetUserId === undefined) {
			setStatus("Select a player first.", false);
			return;
		}
		const value = parseAdminValue(box.Text);
		if (value === undefined) {
			setStatus("Use a whole number or suffix, e.g. 1.05m, 1.505k, 20,000.", false);
			return;
		}

		task.spawn(() => {
			const [requestOk, response] = pcall(() => Network.invokeServer("AdminSetStat", targetUserId, stat, value));
			if (!requestOk || !response) {
				setStatus("No response from the owning server.", false);
				return;
			}
			setStatus(response.Message, response.Success);
			if (response.Success) {
				statDisplay[stat](formatCompact(value));
				refreshPlayers();
			}
		});
	};

	const resetSelected = () => {
		const targetUserId = selectedUserId;
		if (targetUserId === undefined) {
			setStatus("Select a player first.", false);
			return;
		}
		if (resettingUserId !== targetUserId) {
			resettingUserId = targetUserId;
			setStatus("Press RESET DATA again to confirm.", false);
			return;
		}
		resettingUserId = undefined;
		task.spawn(() => {
			const [requestOk, response] = pcall(() => Network.invokeServer("AdminResetData", targetUserId));
			if (!requestOk || !response) {
				setStatus("No response from the owning server.", false);
				return;
			}
			setStatus(response.Message, response.Success);
			if (response.Success) {
				selectedUserId = undefined;
				selectedUsername = undefined;
				selectedLabel("No player selected");
				refreshPlayers();
			}
		});
	};

	const makeStatRow = (name: string, box: TextBox, stat: AdminStat, order: number) => {
		const icon = stat === "Clicks" ? Assets.baseCurrency : stat === "Rebirths" ? Assets.rebirth : Assets.gem;
		return create("Frame")({
			Name: name + "Row", Size: new UDim2(1, 0, 0, 112), BackgroundTransparency: 1, LayoutOrder: order,
			[0]: Price({
				name: name + "CurrentValue", icon,
				value: () => name + "  " + statDisplay[stat](),
				height: 34, iconSize: 27, textSize: 24,
				fontFace: Theme.fonts.display, color: Color3.fromRGB(240, 242, 250),
				strokeColor: Theme.colors.textOutline, strokeThickness: 2,
				position: UDim2.fromOffset(140, 17),
			}),
			[1]: box,
			[2]: SimButton({
				name: "Set" + name, text: "SET", size: UDim2.fromOffset(112, 48),
				position: UDim2.fromOffset(190, 64), color: Color3.fromRGB(65, 175, 115),
				textSize: 23, onClick: () => setStat(stat, box),
			}),
		});
	};

	const rows: Record<number, Instance> = {
		[0]: create("UIListLayout")({ Padding: new UDim(0, 10), SortOrder: Enum.SortOrder.LayoutOrder }),
	};
	for (let i = 0; i < MAX_VISIBLE_PLAYERS; i++) {
		const index = i;
		const label = source("");
		const visible = source(false);
		setRowLabels.push((value) => label(value));
		setRowVisibility.push((value) => visible(value));
		rows[i + 1] = SimButton({
			name: `PlayerRow${i + 1}`, text: () => label(),
			size: new UDim2(1, -8, 0, 48), color: Color3.fromRGB(55, 85, 145),
			textSize: 19, visible: () => visible(),
			onClick: () => selectPlayer(playerEntries[index]),
		});
	}



	let searchThread: thread | undefined;
	let statsRefreshThread: thread | undefined;
	dropdownVisible(true);
	const searchConnection = searchBox.GetPropertyChangedSignal("Text").Connect(() => {
		const [currentQuery] = string.gsub(searchBox.Text.lower(), "^%s*(.-)%s*$", "%1");
		playerEntries.clear();
		for (let i = 0; i < MAX_VISIBLE_PLAYERS; i++) {
			setRowLabels[i]("");
			setRowVisibility[i](false);
		}
		dropdownVisible(true);
		if (searchThread) task.cancel(searchThread);
		searchThread = task.delay(0.15, () => {
			searchThread = undefined;
			refreshPlayers();
		});
	});
	cleanup(() => {
		searchConnection.Disconnect();
		if (searchThread) task.cancel(searchThread);
		if (statsRefreshThread) task.cancel(statsRefreshThread);
	});

	statsRefreshThread = task.spawn(() => {
		while (true) {
			task.wait(2.5);
			if (loading) continue;
			const targetUserId = selectedUserId;
			const username = selectedUsername;
			if (targetUserId === undefined || username === undefined) continue;
			const [requestOk, result] = pcall(() => Network.invokeServer("SearchAdminPlayers", username));
			if (!requestOk || !result) continue;
			const current = result.find((entry) => entry.UserId === targetUserId);
			if (!current || selectedUserId !== targetUserId) continue;
			updateStatDisplay(current);
		}
	});

	const left = create("Frame")({
		Name: "PlayerList", Size: new UDim2(0, 310, 1, 0),
		BackgroundTransparency: 1,
		[0]: create("TextLabel")({
			Size: new UDim2(1, 0, 0, 36), BackgroundTransparency: 1,
			Text: "ONLINE PLAYERS", TextSize: 22, FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(235, 238, 250),
		}),
		[1]: searchBox,
		[2]: create("ScrollingFrame")({
			Name: "PlayerDropdown", Visible: dropdownVisible,
			Size: new UDim2(1, 0, 1, -92), Position: UDim2.fromOffset(0, 88),
			BackgroundTransparency: 1, BorderSizePixel: 0, ScrollBarThickness: 6,
			CanvasSize: UDim2.fromScale(0, 0), AutomaticCanvasSize: Enum.AutomaticSize.Y,
			ScrollingDirection: Enum.ScrollingDirection.Y, ...rows,
		}),
	});

	const right = create("Frame")({
		Name: "Editor", Size: new UDim2(1, -330, 1, 0), Position: UDim2.fromOffset(330, 0),
		BackgroundTransparency: 1,
		[0]: create("TextLabel")({
			Name: "SelectedPlayer", Size: new UDim2(1, 0, 0, 44),
			BackgroundTransparency: 1, Text: selectedLabel, TextSize: 25,
			FontFace: Theme.fonts.display, TextColor3: Color3.fromRGB(255, 220, 115),
			TextXAlignment: Enum.TextXAlignment.Left,
		}),
		[1]: create("TextLabel")({
			Size: new UDim2(1, 0, 0, 30), Position: UDim2.fromOffset(0, 48),
			BackgroundTransparency: 1, Text: "Enter values like 1m, 1.05m, 1.505k or 20,000",
			TextSize: 17, FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(165, 175, 205), TextXAlignment: Enum.TextXAlignment.Left,
		}),
		[2]: create("Frame")({
			Name: "StatRows", Size: new UDim2(1, 0, 0, 360), Position: UDim2.fromOffset(0, 90),
			BackgroundTransparency: 1,
			[0]: create("UIListLayout")({ Padding: new UDim(0, 10), SortOrder: Enum.SortOrder.LayoutOrder }),
			[1]: makeStatRow("CLICKS", clicksBox, "Clicks", 1),
			[2]: makeStatRow("REBIRTHS", rebirthsBox, "Rebirths", 2),
			[3]: makeStatRow("GEMS", gemsBox, "Gems", 3),
		}),
		[3]: SimButton({
			name: "ResetData", text: "RESET DATA", size: new UDim2(1, 0, 0, 62),
			position: UDim2.fromOffset(0, 470), color: Color3.fromRGB(210, 65, 75),
			textSize: 29, onClick: resetSelected,
		}),
		[4]: create("TextLabel")({
			Name: "Status", Size: new UDim2(1, 0, 0, 72), Position: UDim2.fromOffset(0, 545),
			BackgroundTransparency: 1, Text: status, TextWrapped: true,
			TextSize: 20, FontFace: Theme.fonts.bold, TextColor3: statusColor,
			TextXAlignment: Enum.TextXAlignment.Left, TextYAlignment: Enum.TextYAlignment.Top,
		}),
	});

	return Window({
		name: "AdminPanel", title: "ADMIN PANEL",
		size: UDim2.fromOffset(900, 600), visible: open,
		onClose: () => UiStore.close(), instantClose: UiStore.isInstantClosing("admin"),
		children: [
			create("Frame")({
				Name: "AdminContent", Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1, [0]: left, [1]: right,
			}),
		],
	});
}
