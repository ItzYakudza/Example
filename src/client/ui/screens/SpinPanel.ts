
import { cleanup, create, source } from "@rbxts/vide";
import { Connector } from "shared/Connector";
import { SpinController } from "client/controllers/SpinController";
import { SimButton } from "client/ui/components/SimButton";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { useClock } from "client/ui/utils/clock";
import { Effects } from "client/ui/effects/Effects";
import {
	Rarity,
	SPIN_COST,
	SPIN_DURATION,
	SPIN_PRIZES,
	SpinPrize,
	rollPrize,
} from "shared/config/Spin";
import { formatTime } from "shared/utils/FormatTime";
import { VIP_GEM_MULTIPLIER } from "shared/config/Monetization";
import { formatCompact } from "shared/utils/FormatNumber";

const CARD_WIDTH = 160;
const CARD_HEIGHT = 186;
const GAP = 10;
const PITCH = CARD_WIDTH + GAP;
const VIEW_WIDTH = 852;
const STRIP_CARDS = 56;
const TARGET_INDEX = 46;

const RARITY_COLOR: Record<Rarity, Color3> = {
	Common: Color3.fromRGB(96, 112, 180),
	Rare: Color3.fromRGB(60, 160, 230),
	Epic: Color3.fromRGB(170, 90, 230),
	Legendary: Color3.fromRGB(255, 180, 40),
};

function makeCard(prize: SpinPrize, order: number, vip: boolean): Frame {
	const isGems = prize.Gems !== undefined;
	const gemAmount = prize.Gems !== undefined ? math.floor(prize.Gems * (vip ? VIP_GEM_MULTIPLIER : 1)) : 0;
	const amountText = prize.Gems !== undefined ? `+${formatCompact(gemAmount)}` : `x${formatCompact(prize.ClickBurst ?? 0)}`;

	return create("Frame")({
		Name: "Card",
		Size: UDim2.fromOffset(CARD_WIDTH, CARD_HEIGHT),
		BackgroundColor3: RARITY_COLOR[prize.Rarity],
		BorderSizePixel: 0,
		LayoutOrder: order,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
		[1]: create("UIStroke")({
			Color: Theme.colors.outline,
			Thickness: Theme.sizes.strokeStrong,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		[2]: create("UIGradient")({
			Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(150, 150, 170)),
			Rotation: 90,
		}),
		[3]: create("ImageLabel")({
			Size: UDim2.fromOffset(72, 72),
			Position: new UDim2(0.5, 0, 0, 16),
			AnchorPoint: new Vector2(0.5, 0),
			BackgroundTransparency: 1,
			Image: isGems ? Assets.gem : Assets.baseCurrency,
			ScaleType: Enum.ScaleType.Fit,
		}),
		[4]: create("TextLabel")({
			Size: new UDim2(1, 0, 0, 44),
			Position: UDim2.fromOffset(0, 94),
			BackgroundTransparency: 1,
			Text: amountText,
			TextSize: 38,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),

			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: Theme.sizes.strokeStrong,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
		[5]: create("TextLabel")({
			Size: new UDim2(1, 0, 0, 22),
			Position: UDim2.fromOffset(0, 142),
			BackgroundTransparency: 1,
			Text: isGems ? "GEMS" : "CLICKS",
			TextSize: 18,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),

			[0]: create("UIStroke")({
				Color: Theme.colors.textOutline,
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	});
}

function randomPrizeIndex(): number {
	return rollPrize(math.random());
}

/** Lucky Spin: лента с призами замедляется и останавливается на призе, который выбрал сервер. */
export function SpinPanel() {
	const lifecycle = new Connector();
	cleanup(() => lifecycle.dispose());
	const open = UiStore.isOpen("spin");
	const nextFreeSpin = PlayerDataStore.getWhen<number>(open, ["NextFreeSpin"]);
	const gems = PlayerDataStore.getWhen<number>(open, ["Gems"]);
	const gamePasses = PlayerDataStore.getWhen<Record<string, { Owned?: boolean }>>(open, ["GamePasses"]);
	const ownsVip = () => gamePasses()?.VIP?.Owned === true;
	const clock = useClock(open);

	const status = source("Spin to win a prize!");
	const busy = source(false);

	const freeReady = () => clock() >= (nextFreeSpin() ?? 0);
	const canAfford = () => (gems() ?? 0) >= SPIN_COST;

	// ---------- Лента ----------
	const strip = create("Frame")({
		Name: "Strip",
		Size: new UDim2(0, 0, 1, -16),
		Position: UDim2.fromOffset(0, 8),
		AutomaticSize: Enum.AutomaticSize.X,
		BackgroundTransparency: 1,

		[0]: create("UIListLayout")({
			FillDirection: Enum.FillDirection.Horizontal,
			Padding: new UDim(0, GAP),
			SortOrder: Enum.SortOrder.LayoutOrder,
			VerticalAlignment: Enum.VerticalAlignment.Center,
		}),
	});

	const fillStrip = (indices: number[]) => {
		for (const child of strip.GetChildren()) {
			if (child.IsA("Frame")) child.Destroy();
		}
		for (let i = 0; i < indices.size(); i++) {
			makeCard(SPIN_PRIZES[indices[i]], i + 1, ownsVip()).Parent = strip;
		}
	};

	// Начальное содержимое, чтобы лента не была пустой до первого спина
	const idle: number[] = [];
	for (let i = 0; i < 12; i++) idle.push(randomPrizeIndex());
	fillStrip(idle);

	const run = () => {
		if (busy()) return;
		busy(true);
		status("Spinning...");

		lifecycle.spawn(() => {
			const result = SpinController.spin();
			if (!result.Success) {
				status(result.Message);
				busy(false);
				return;
			}

			// Лента: случайные призы, а на позиции TARGET_INDEX выигранный
			const indices: number[] = [];
			for (let i = 0; i < STRIP_CARDS; i++) {
				indices.push(i === TARGET_INDEX ? result.PrizeIndex : randomPrizeIndex());
			}
			fillStrip(indices);

			strip.Position = UDim2.fromOffset(0, 8);
			const finalX = -(TARGET_INDEX * PITCH + CARD_WIDTH / 2 - VIEW_WIDTH / 2) + math.random(-55, 55);
			const animation = lifecycle.child();
			animation.tween(
				strip,
				new TweenInfo(SPIN_DURATION, Enum.EasingStyle.Quint, Enum.EasingDirection.Out),
				{ Position: UDim2.fromOffset(finalX, 8) },
				true,
				state => {
					if (state === Enum.PlaybackState.Completed && lifecycle.isConnected()) {
						const prize = SPIN_PRIZES[result.PrizeIndex];
						status(result.Message);
						if (prize.Rarity === "Epic" || prize.Rarity === "Legendary") Effects.flash();
						if (prize.Gems !== undefined) Effects.burst(Assets.gem, new UDim2(0.5, 0, 0.5, 0), 12);
						busy(false);
					}
					animation.dispose();
				},
			);
		});
	};

	const viewport = create("Frame")({
		Name: "Viewport",
		Size: new UDim2(1, 0, 0, 202),
		Position: UDim2.fromOffset(0, 0),
		BackgroundColor3: Color3.fromRGB(18, 20, 40),
		BorderSizePixel: 0,
		ClipsDescendants: true,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(10, 11, 24),
			Thickness: Theme.sizes.strokeStrong,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		[2]: strip,
		// Указатель по центру
		[3]: create("Frame")({
			Name: "Marker",
			Size: new UDim2(0, 6, 1, 0),
			Position: new UDim2(0.5, 0, 0, 0),
			AnchorPoint: new Vector2(0.5, 0),
			BackgroundColor3: Color3.fromRGB(255, 220, 90),
			BorderSizePixel: 0,
			ZIndex: 2,
		}),
	});

	return Window({
		name: "SpinPanel",
		title: "LUCKY SPIN",
		size: UDim2.fromOffset(900, 560),
		visible: open,
		onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("spin"),
		children: [
			viewport,

			create("TextLabel")({
				Name: "Info",
				Size: new UDim2(1, 0, 0, 34),
				Position: UDim2.fromOffset(0, 214),
				BackgroundTransparency: 1,
				Text: () =>
					freeReady()
						? "Free spin is ready!"
						: `Free spin in ${formatTime((nextFreeSpin() ?? 0) - clock(), { style: "units", trimLeadingZeros: true })}`,
				TextSize: 26,
				FontFace: Theme.fonts.display,
				TextColor3: () => (freeReady() ? Color3.fromRGB(110, 235, 130) : Color3.fromRGB(215, 220, 245)),

				[0]: create("UIStroke")({
					Color: Theme.colors.textOutline,
					Thickness: 3,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),

			create("TextLabel")({
				Name: "Status",
				Size: new UDim2(1, 0, 0, 30),
				Position: UDim2.fromOffset(0, 260),
				BackgroundTransparency: 1,
				Text: status,
				TextSize: 22,
				FontFace: Theme.fonts.bold,
				TextColor3: Color3.fromRGB(255, 230, 140),
			}),

			SimButton({
				name: "SpinButton",
				text: () => (freeReady() ? "FREE SPIN" : `SPIN  (${SPIN_COST} gems)`),
				size: new UDim2(1, 0, 0, 72),
				position: UDim2.fromOffset(0, 302),
				anchorPoint: new Vector2(0, 0),
				color: () => (freeReady() ? Color3.fromRGB(70, 200, 100) : Color3.fromRGB(70, 130, 230)),
				strokeColor: Theme.colors.outline,
				textSize: 36,
				disabled: () => busy() || (!freeReady() && !canAfford()),
				onClick: run,
			}),
		],
	});
}
