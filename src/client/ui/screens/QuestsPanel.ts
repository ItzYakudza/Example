import { cleanup, create, source } from "@rbxts/vide";
import { Connector } from "shared/Connector";
import { QuestController } from "client/controllers/QuestController";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { Assets } from "client/ui/theme/Assets";
import { DAILY_QUESTS, DailyQuestDefinition } from "shared/config/Quests";
import type { QuestProgress } from "shared/data/PlayerData";
import { formatCompact } from "shared/utils/FormatNumber";

function QuestCard(
	quest: DailyQuestDefinition,
	progress: () => QuestProgress | undefined,
	busy: () => boolean,
	claim: () => void,
	order: number,
): Frame {
	const current = () => math.min(quest.Target, progress()?.[quest.Id] ?? 0);
	const complete = () => current() >= quest.Target;
	const claimed = () => progress()?.Claimed[quest.Id] ?? false;

	return create("Frame")({
		Name: quest.Id + "Quest",
		Size: new UDim2(1, -12, 0, 132),
		BackgroundColor3: Color3.fromRGB(42, 48, 92),
		BorderSizePixel: 0,
		LayoutOrder: order,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 3 }),
		[2]: create("UIGradient")({
			Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(155, 165, 205)),
			Rotation: 90,
		}),
		[3]: create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, -210, 0, 34),
			Position: UDim2.fromOffset(18, 10),
			BackgroundTransparency: 1,
			Text: quest.Title,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextSize: 27,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2.5, LineJoinMode: Enum.LineJoinMode.Bevel }),
		}),
		[4]: create("TextLabel")({
			Name: "Description",
			Size: new UDim2(1, -210, 0, 24),
			Position: UDim2.fromOffset(20, 45),
			BackgroundTransparency: 1,
			Text: quest.Description,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextSize: 17,
			FontFace: Theme.fonts.regular,
			TextColor3: Color3.fromRGB(220, 225, 245),
		}),
		[5]: create("Frame")({
			Name: "ProgressTrack",
			Size: new UDim2(1, -220, 0, 18),
			Position: UDim2.fromOffset(20, 88),
			BackgroundColor3: Color3.fromRGB(22, 26, 52),
			BorderSizePixel: 0,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("Frame")({
				Name: "Fill",
				Size: () => new UDim2(current() / quest.Target, 0, 1, 0),
				BackgroundColor3: Color3.fromRGB(85, 220, 125),
				BorderSizePixel: 0,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("UIGradient")({ Color: Theme.gradients.green, Rotation: 90 }),
			}),
		}),
		[6]: create("TextLabel")({
			Name: "Progress",
			Size: UDim2.fromOffset(180, 24),
			Position: UDim2.fromOffset(20, 106),
			BackgroundTransparency: 1,
			Text: () => `${formatCompact(current())} / ${formatCompact(quest.Target)}`,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextSize: 17,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(255, 255, 255),
		}),
		[7]: create("ImageLabel")({
			Name: "RewardIcon",
			Size: UDim2.fromOffset(30, 30),
			Position: new UDim2(1, -160, 0, 20),
			BackgroundTransparency: 1,
			Image: Assets.gem,
			ScaleType: Enum.ScaleType.Fit,
		}),
		[8]: create("TextLabel")({
			Name: "Reward",
			Size: UDim2.fromOffset(100, 30),
			Position: new UDim2(1, -125, 0, 20),
			BackgroundTransparency: 1,
			Text: `+${quest.Reward}`,
			TextXAlignment: Enum.TextXAlignment.Left,
			TextSize: 23,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(180, 245, 255),
			[0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2, LineJoinMode: Enum.LineJoinMode.Bevel }),
		}),
		[9]: SimButton({
			name: quest.Id + "Claim",
			text: () => claimed() ? "CLAIMED" : complete() ? "CLAIM" : "IN PROGRESS",
			size: UDim2.fromOffset(174, 54),
			position: new UDim2(1, -18, 1, -16),
			anchorPoint: new Vector2(1, 1),
			color: () => claimed()
				? Color3.fromRGB(80, 110, 90)
				: complete()
					? Color3.fromRGB(75, 205, 110)
					: Color3.fromRGB(85, 95, 140),
			strokeColor: Theme.colors.outline,
			textSize: 23,
			disabled: () => busy() || claimed() || !complete(),
			onClick: claim,
		}),
	});
}

/** Three daily tasks. Progress and rewards are validated and persisted by the server. */
export function QuestsPanel() {
	const lifecycle = new Connector();
	cleanup(() => lifecycle.dispose());
	const open = UiStore.isOpen("quests");
	const progress = PlayerDataStore.getWhen<QuestProgress>(open, ["Quests"]);
	const busy = source(false);
	const status = source("");

	const claim = (questId: string) => {
		if (busy()) return;
		busy(true);
		lifecycle.spawn(() => {
			const result = QuestController.claim(questId);
			status(result.Message);
			busy(false);
		});
	};

	const list = create("ScrollingFrame")({
		Name: "QuestList",
		Size: new UDim2(1, 0, 1, -34),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ScrollBarThickness: 7,
		ScrollBarImageColor3: Color3.fromRGB(130, 150, 210),
		CanvasSize: UDim2.fromScale(0, 0),
		AutomaticCanvasSize: Enum.AutomaticSize.Y,
		ScrollingDirection: Enum.ScrollingDirection.Y,
		[0]: create("UIListLayout")({
			Padding: new UDim(0, 12),
			SortOrder: Enum.SortOrder.LayoutOrder,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
		}),
	});
	for (let index = 0; index < DAILY_QUESTS.size(); index++) {
		const quest = DAILY_QUESTS[index];
		QuestCard(quest, progress, busy, () => claim(quest.Id), index + 1).Parent = list;
	}

	return Window({
		name: "QuestsPanel",
		title: "DAILY QUESTS",
		size: UDim2.fromOffset(820, 570),
		visible: open,
		onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("quests"),
		children: [
			list,
			create("TextLabel")({
				Name: "Status",
				Size: new UDim2(1, 0, 0, 26),
				Position: new UDim2(0, 0, 1, -28),
				BackgroundTransparency: 1,
				Text: status,
				TextSize: 18,
				FontFace: Theme.fonts.bold,
				TextColor3: Color3.fromRGB(255, 230, 140),
			}),
		],
	});
}
