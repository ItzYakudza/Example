import { cleanup, create, effect, source } from "@rbxts/vide";
import { Network } from "shared/network/Network";
import { Connector } from "shared/Connector";
import { AdminGamePass, AdminPlayerInfo, AdminResult, AdminStat } from "shared/network/Events";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { Price } from "client/ui/components/Price";
import { applyGemPriceGradient } from "client/ui/utils/priceStyles";
import { Assets } from "client/ui/theme/Assets";
import { formatCompact } from "shared/utils/FormatNumber";
import { BigNum } from "shared/utils/BigNum";
import { NUMBER_SUFFIXES } from "shared/utils/NumberSuffixes";

const MAX_VISIBLE_PLAYERS = 100;
const COLOR_OK = Color3.fromRGB(110, 235, 130);
const COLOR_ERROR = Color3.fromRGB(255, 110, 110);

function getPlayerLabel(entry: AdminPlayerInfo, maxLength: number): string {
	const role = entry.Role === "Owner" ? "OWNER" : entry.Role === "Admin" ? "ADMIN" : "PLAYER";
	const suffix = " · " + (entry.IsOnline ? "ONLINE" : "OFFLINE") + " · " + role;
	const identity = entry.DisplayName + " (@" + entry.Name + ")";
	const available = math.max(8, maxLength - suffix.size());
	const shortened = identity.size() > available
		? string.sub(identity, 1, available - 3) + "..."
		: identity;
	return shortened + suffix;
}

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
	let selectedIsOnline = false;
	const searchBox = create("TextBox")({
		Name: "GlobalPlayerSearch", Size: new UDim2(1, 0, 0, 42), Position: UDim2.fromOffset(0, 38),
		BackgroundColor3: Color3.fromRGB(22, 25, 45), BorderSizePixel: 0, Text: "",
		PlaceholderText: "Search username or UserId...", PlaceholderColor3: Color3.fromRGB(130, 135, 165),
		TextColor3: Color3.fromRGB(255, 255, 255), TextSize: 19, FontFace: Theme.fonts.bold, ClearTextOnFocus: false,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.inputCorner) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(12, 14, 28), Thickness: Theme.sizes.inputStroke }),
	});
	let loading = false;
	let refreshGeneration = 0;
	let resettingUserId: number | undefined;
	let confirmingBanUserId: number | undefined;

	const clicksBox = create("TextBox")({
		Name: "ClicksInput", Size: UDim2.fromOffset(170, 42), Position: UDim2.fromOffset(0, 48),
		BackgroundColor3: Color3.fromRGB(22, 25, 45), Text: "", PlaceholderText: "New value",
		PlaceholderColor3: Color3.fromRGB(130, 135, 165), TextColor3: Color3.fromRGB(255, 255, 255),
		TextSize: 22, FontFace: Theme.fonts.display, ClearTextOnFocus: false,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.inputCorner) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(12, 14, 28), Thickness: Theme.sizes.inputStroke }),
	});
	const rebirthsBox = create("TextBox")({
		Name: "RebirthsInput", Size: UDim2.fromOffset(170, 42), Position: UDim2.fromOffset(0, 48),
		BackgroundColor3: Color3.fromRGB(22, 25, 45), Text: "", PlaceholderText: "New value",
		PlaceholderColor3: Color3.fromRGB(130, 135, 165), TextColor3: Color3.fromRGB(255, 255, 255),
		TextSize: 24, FontFace: Theme.fonts.display, ClearTextOnFocus: false,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.inputCorner) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(12, 14, 28), Thickness: Theme.sizes.inputStroke }),
	});
	const gemsBox = create("TextBox")({
		Name: "GemsInput", Size: UDim2.fromOffset(170, 42), Position: UDim2.fromOffset(0, 48),
		BackgroundColor3: Color3.fromRGB(22, 25, 45), Text: "", PlaceholderText: "New value",
		PlaceholderColor3: Color3.fromRGB(130, 135, 165), TextColor3: Color3.fromRGB(255, 255, 255),
		TextSize: 24, FontFace: Theme.fonts.display, ClearTextOnFocus: false,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.inputCorner) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(12, 14, 28), Thickness: Theme.sizes.inputStroke }),
	});

	const unbanUserIdBox = create("TextBox")({
		Name: "UnbanUserId", Size: new UDim2(0, 180, 0, 40), Position: UDim2.fromOffset(0, 544),
		BackgroundColor3: Color3.fromRGB(22, 25, 45), BorderSizePixel: 0, Text: "",
		PlaceholderText: "UserId to unban", PlaceholderColor3: Color3.fromRGB(130, 135, 165),
		TextColor3: Color3.fromRGB(255, 255, 255), TextSize: 17, FontFace: Theme.fonts.bold,
		ClearTextOnFocus: false,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.inputCorner) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(12, 14, 28), Thickness: Theme.sizes.inputStroke }),
	});
	const reasonBox = create("TextBox")({
		Name: "ModerationReason", Size: new UDim2(1, -190, 0, 40), Position: UDim2.fromOffset(190, 544),
		BackgroundColor3: Color3.fromRGB(22, 25, 45), BorderSizePixel: 0, Text: "",
		PlaceholderText: "Reason (optional, max 160 chars)", PlaceholderColor3: Color3.fromRGB(130, 135, 165),
		TextColor3: Color3.fromRGB(255, 255, 255), TextSize: 18, FontFace: Theme.fonts.bold,
		ClearTextOnFocus: false,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.inputCorner) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(12, 14, 28), Thickness: Theme.sizes.inputStroke }),
	});
	const announcementBox = create("TextBox")({
		Name: "AnnouncementInput", Size: new UDim2(1, -170, 0, 42), Position: UDim2.fromOffset(0, 592),
		BackgroundColor3: Color3.fromRGB(22, 25, 45), BorderSizePixel: 0, Text: "",
		PlaceholderText: "Global announcement (max 180 chars)", PlaceholderColor3: Color3.fromRGB(130, 135, 165),
		TextColor3: Color3.fromRGB(255, 255, 255), TextSize: 18, FontFace: Theme.fonts.bold,
		ClearTextOnFocus: false,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, Theme.sizes.inputCorner) }),
		[1]: create("UIStroke")({ Color: Color3.fromRGB(12, 14, 28), Thickness: Theme.sizes.inputStroke }),
	});

	const requests = new Connector();
	const setStatus = (message: string, success: boolean) => {
		status(message);
		statusColor(success ? COLOR_OK : COLOR_ERROR);
	};

	const refreshPlayers = () => {
		if (!open() || loading) return;
		const [query] = string.gsub(searchBox.Text.lower(), "^%s*(.-)%s*$", "%1");
		loading = true;
		const generation = ++refreshGeneration;
		dropdownVisible(true);
		for (const setVisible of setRowVisibility) setVisible(false);
		playerEntries.clear();
		status(query.size() === 0 ? "Loading players on this server..." : "Checking this server first...");
		statusColor(Color3.fromRGB(255, 220, 120));
		requests.spawn(() => {
			const [requestOk, result] = pcall(() => Network.invokeServer("SearchAdminPlayers", query));
			if (!open() || generation !== refreshGeneration) return;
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
				setRowLabels[i](entry ? getPlayerLabel(entry, 30) : "");
				setRowVisibility[i](entry !== undefined);
			}
			if (selectedUserId !== undefined) {
				const selected = playerEntries.find((entry) => entry.UserId === selectedUserId);
				if (selected) {
					selectedLabel(getPlayerLabel(selected, 52));
					selectedIsOnline = selected.IsOnline;
					updateStatDisplay(selected);
				} else {
					// Keep the selected target while the dropdown is filtered by another query.
				}
			}
			if (result.size() === 0) {
				setStatus(query.size() === 0 ? "No players are available on this server." : "No matching players found.", true);
			} else if (query.size() === 0) {
				setStatus(result.size() + " player(s) found.", true);
			} else {
				setStatus(result.size() + " matching player(s) found.", true);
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
		selectedIsOnline = entry.IsOnline;
		selectedLabel(getPlayerLabel(entry, 52));
		updateStatDisplay(entry);
		clicksBox.Text = "";
		rebirthsBox.Text = "";
		gemsBox.Text = "";
		reasonBox.Text = "";
		resettingUserId = undefined;
		confirmingBanUserId = undefined;
		setStatus(`Selected @${entry.Name} · UserId ${entry.UserId}.`, true);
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

		requests.spawn(() => {
			const [requestOk, response] = pcall(() => Network.invokeServer("AdminSetStat", targetUserId, stat, value));
			if (!open()) return;
			if (!requestOk || !response) {
				setStatus("No response from the owning server.", false);
				return;
			}
			setStatus(response.Message, response.Success);
			if (response.Success) {
				statDisplay[stat](formatCompact(value));
				box.Text = "";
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
			if (!open()) return;
			if (!requestOk || !response) {
				setStatus("No response from the owning server.", false);
				return;
			}
			setStatus(response.Message, response.Success);
			if (response.Success) {
				selectedUserId = undefined;
				selectedUsername = undefined;
				selectedIsOnline = false;
				selectedLabel("No player selected");
				clicksBox.Text = "";
				rebirthsBox.Text = "";
				gemsBox.Text = "";
				statDisplay.Clicks("0");
				statDisplay.Rebirths("0");
				statDisplay.Gems("0");
				refreshPlayers();
			}
		});
	};

	const selectedTarget = () => {
		if (selectedUserId === undefined) { setStatus("Select a player first.", false); return undefined; }
		return selectedUserId;
	};
	const runModeration = (operation: "AdminKick" | "AdminBan" | "AdminUnban") => {
		let targetUserId: number | undefined;
		if (operation === "AdminUnban" && unbanUserIdBox.Text.size() > 0) {
			const parsedId = tonumber(unbanUserIdBox.Text);
			if (parsedId !== undefined && parsedId > 0 && parsedId < 2 ** 53 && math.floor(parsedId) === parsedId) {
				targetUserId = parsedId;
			} else {
				setStatus("Enter a valid UserId to unban.", false);
				return;
			}
		} else {
			targetUserId = selectedTarget();
		}
		if (targetUserId === undefined) return;
		const targetId = targetUserId;
		if (operation === "AdminBan") {
			if (confirmingBanUserId !== targetId) {
				confirmingBanUserId = targetId;
				setStatus("Press BAN again to confirm this permanent ban.", false);
				return;
			}
			confirmingBanUserId = undefined;
		} else {
			confirmingBanUserId = undefined;
		}
		const reason = string.sub(reasonBox.Text, 1, 160);
		task.spawn(() => {
			const [ok, response] = pcall(() => {
				if (operation === "AdminKick") return Network.invokeServer("AdminKick", targetId, reason);
				if (operation === "AdminBan") return Network.invokeServer("AdminBan", targetId, reason);
				return Network.invokeServer("AdminUnban", targetId);
			});
			if (!open()) return;
			if (!ok || !response) { setStatus("No response from the server.", false); return; }
			setStatus(response.Message, response.Success);
		});
	};
	const grantGamePass = (passId: AdminGamePass) => {
		const targetUserId = selectedTarget();
		if (targetUserId === undefined) return;
		task.spawn(() => {
			const [ok, response] = pcall(() => Network.invokeServer("AdminGrantGamePass", targetUserId, passId));
			if (!open()) return;
			if (!ok || !response) { setStatus("No response from the owning server.", false); return; }
			setStatus(response.Message, response.Success);
		});
	};
	const sendAnnouncement = () => {
		const message = string.sub(announcementBox.Text, 1, 180);
		if (message.size() === 0) { setStatus("Write an announcement first.", false); return; }
		task.spawn(() => {
			const [ok, response] = pcall(() => Network.invokeServer("AdminAnnounce", message));
			if (!open()) return;
			if (!ok || !response) { setStatus("Announcement service did not respond.", false); return; }
			setStatus(response.Message, response.Success);
			if (response.Success) announcementBox.Text = "";
		});
	};

	const makeStatRow = (name: string, box: TextBox, stat: AdminStat, order: number) => {
		const icon = stat === "Clicks" ? Assets.baseCurrency : stat === "Rebirths" ? Assets.rebirth : Assets.gem;
		const currentPrice = Price({
			name: name + "CurrentValue", icon,
			value: () => name + "  " + statDisplay[stat](),
			height: 30, iconSize: 24, textSize: 21,
			fontFace: Theme.fonts.display,
			color: stat === "Gems" ? Color3.fromRGB(255, 255, 255) : Color3.fromRGB(240, 242, 250),
			strokeColor: Theme.colors.textOutline, strokeThickness: 2,
			position: UDim2.fromOffset(145, 15),
		});
		if (stat === "Gems") applyGemPriceGradient(currentPrice);
		return create("Frame")({
			Name: name + "Row", Size: new UDim2(1, 0, 0, 94), BackgroundTransparency: 1, LayoutOrder: order,
			[0]: currentPrice,
			[1]: box,
			[2]: SimButton({
				name: "Set" + name, text: "SET", size: UDim2.fromOffset(108, 42),
				position: UDim2.fromOffset(190, 48), color: Color3.fromRGB(65, 175, 115),
				textSize: 20, onClick: () => setStat(stat, box),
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



	let statsRefreshThread: thread | undefined;
	const searchConnection = searchBox.GetPropertyChangedSignal("Text").Connect(() => {
		if (!open()) return;
		const [currentQuery] = string.gsub(searchBox.Text.lower(), "^%s*(.-)%s*$", "%1");
		playerEntries.clear();
		for (let i = 0; i < MAX_VISIBLE_PLAYERS; i++) {
			setRowLabels[i]("");
			setRowVisibility[i](false);
		}
		dropdownVisible(true);
		refreshPlayers();
	});
	cleanup(() => {
		requests.dispose();
		searchConnection.Disconnect();
		if (statsRefreshThread) task.cancel(statsRefreshThread);
	});
	effect(() => {
		if (!open()) {
			refreshGeneration++;
			loading = false;
			dropdownVisible(false);
			if (statsRefreshThread) {
				task.cancel(statsRefreshThread);
				statsRefreshThread = undefined;
			}
			return;
		}
		dropdownVisible(true);
		refreshPlayers();

		// Cross-server selected-player stats have no push stream yet, so keep the
		// intentional refresh interval, but only while this panel is actually open.
		if (!statsRefreshThread) {
			statsRefreshThread = task.spawn(() => {
				while (open()) {
					task.wait(2.5);
					if (!open() || loading) continue;
					const targetUserId = selectedUserId;
					const username = selectedUsername;
					if (targetUserId === undefined || username === undefined || !selectedIsOnline) continue;
					const [requestOk, result] = pcall(() => Network.invokeServer("SearchAdminPlayers", username));
					if (!open() || !requestOk || !result) continue;
					const current = result.find((entry) => entry.UserId === targetUserId);
					if (!current || selectedUserId !== targetUserId) continue;
					selectedIsOnline = current.IsOnline;
					selectedLabel(getPlayerLabel(current, 52));
					updateStatDisplay(current);
				}
				statsRefreshThread = undefined;
			});
		}
	});

	const left = create("Frame")({
		Name: "PlayerList", Size: new UDim2(0, 310, 1, 0),
		BackgroundTransparency: 1,
		[0]: create("TextLabel")({
			Size: new UDim2(1, 0, 0, 36), BackgroundTransparency: 1,
			Text: "PLAYERS · ONLINE + OFFLINE", TextSize: 22, FontFace: Theme.fonts.display,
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
			Name: "SelectedPlayer", Size: new UDim2(1, 0, 0, 40),
			BackgroundTransparency: 1, Text: selectedLabel, TextSize: 21,
			FontFace: Theme.fonts.display, TextColor3: Color3.fromRGB(255, 220, 115),
			TextXAlignment: Enum.TextXAlignment.Left,
		}),
		[1]: create("TextLabel")({
			Size: new UDim2(1, 0, 0, 24), Position: UDim2.fromOffset(0, 42),
			BackgroundTransparency: 1, Text: "Numbers: 1m, 1.05m, 1.5k, 50,000",
			TextSize: 15, FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(165, 175, 205), TextXAlignment: Enum.TextXAlignment.Left,
		}),
		[2]: create("Frame")({
			Name: "StatRows", Size: new UDim2(1, 0, 0, 298), Position: UDim2.fromOffset(0, 72),
			BackgroundTransparency: 1,
			[0]: create("UIListLayout")({ Padding: new UDim(0, 8), SortOrder: Enum.SortOrder.LayoutOrder }),
			[1]: makeStatRow("CLICKS", clicksBox, "Clicks", 1),
			[2]: makeStatRow("REBIRTHS", rebirthsBox, "Rebirths", 2),
			[3]: makeStatRow("GEMS", gemsBox, "Gems", 3),
		}),
		[3]: SimButton({
			name: "ResetData", text: "RESET DATA", size: new UDim2(1, 0, 0, 52),
			position: UDim2.fromOffset(0, 382), color: Color3.fromRGB(210, 65, 75),
			textSize: 25, onClick: resetSelected,
		}),
		[4]: SimButton({
			name: "GiveAutoRebirth", text: "GIVE AUTO REBIRTH", size: UDim2.fromOffset(300, 44),
			position: UDim2.fromOffset(0, 440), color: Color3.fromRGB(65, 145, 190),
			textSize: 18, onClick: () => grantGamePass("AutoRebirth"),
		}),
		[5]: SimButton({
			name: "KickPlayer", text: "KICK", size: UDim2.fromOffset(190, 44),
			position: UDim2.fromOffset(0, 492), color: Color3.fromRGB(190, 125, 55),
			textSize: 21, onClick: () => runModeration("AdminKick"),
		}),
		[6]: SimButton({
			name: "BanPlayer", text: "BAN", size: UDim2.fromOffset(190, 44),
			position: UDim2.fromOffset(200, 492), color: Color3.fromRGB(195, 65, 75),
			textSize: 21, onClick: () => runModeration("AdminBan"),
		}),
		[7]: SimButton({
			name: "UnbanPlayer", text: "UNBAN", size: UDim2.fromOffset(190, 44),
			position: UDim2.fromOffset(400, 492), color: Color3.fromRGB(65, 155, 105),
			textSize: 21, onClick: () => runModeration("AdminUnban"),
		}),
		[8]: unbanUserIdBox,
		[9]: reasonBox,
		[10]: announcementBox,
		[11]: SimButton({
			name: "SendAnnouncement", text: "ANNOUNCE", size: UDim2.fromOffset(160, 42),
			position: UDim2.fromOffset(462, 592), color: Color3.fromRGB(100, 85, 190),
			textSize: 19, onClick: sendAnnouncement,
		}),
		[12]: create("TextLabel")({
			Name: "Status", Size: new UDim2(1, 0, 0, 22), Position: UDim2.fromOffset(0, 638),
			BackgroundTransparency: 1, Text: status, TextWrapped: true,
			TextSize: 15, FontFace: Theme.fonts.bold, TextColor3: statusColor,
			TextXAlignment: Enum.TextXAlignment.Left, TextYAlignment: Enum.TextYAlignment.Top,
		}),
	});

	return Window({
		name: "AdminPanel", title: "ADMIN PANEL",
		size: UDim2.fromOffset(1000, 760), visible: open,
		onClose: () => UiStore.close(), instantClose: UiStore.isInstantClosing("admin"),
		children: [
			create("Frame")({
				Name: "AdminContent", Size: UDim2.fromScale(1, 1),
				Position: UDim2.fromOffset(0, 0),
				BackgroundTransparency: 1, [0]: left, [1]: right,
			}),
		],
	});
}
