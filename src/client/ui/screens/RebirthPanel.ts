
import { tween } from "client/ui/utils/tween";
import { onFrame } from "client/ui/utils/frameLoop";
import { cleanup, create, source, effect } from "@rbxts/vide";
import { RebirthController } from "client/controllers/RebirthController";
import { PurchaseController } from "client/controllers/PurchaseController";
import { ProgressBar } from "client/ui/components/ProgressBar";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Price } from "client/ui/components/Price";
import { applyGemPriceGradient } from "client/ui/utils/priceStyles";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import {
	REBIRTH_OPTIONS,
	clickMultiplier,
	rebirthClickMultiplier,
	rebirthBatchCost,
	rebirthBatchGems,
} from "shared/config/Economy";
import { rebirthSlots } from "shared/config/Upgrades";
import { formatCompact, formatGrouped } from "shared/utils/FormatNumber";
import { Connector } from "shared/Connector";

const CARD_WIDTH = 220;
const CARD_HEIGHT = 170;
const GAP = 20;

const COLOR_READY = Color3.fromRGB(70, 200, 100);
const COLOR_WAIT = Color3.fromRGB(72, 78, 138);

function backOut(value: number): number {
	const c1 = 1.70158;
	const c3 = c1 + 1;
	const shifted = value - 1;
	return 1 + c3 * shifted * shifted * shifted + c1 * shifted * shifted;
}

function quintOut(value: number): number {
	const inverse = 1 - value;
	return 1 - inverse * inverse * inverse * inverse * inverse;
}

function multiplierText(rebirths: number): string {
	return `x${formatGrouped(rebirthClickMultiplier(rebirths))}`;
}

function RebirthCard(
	count: number,
	optionIndex: number,
	rebirths: () => number,
	clicks: () => number,
	gemLevel: () => number,
	ownsVip: () => boolean,
	slots: () => number,
	selectedCount: () => number,
	descending: () => boolean,
	open: () => boolean,
) {
	const lifecycle = new Connector();
	cleanup(() => lifecycle.dispose());
	const cost = () => rebirthBatchCost(rebirths(), count);
	const affordable = () => clicks() >= cost();
	const progress = () => math.clamp(clicks() / cost(), 0, 1);
	const insufficientPulseTarget = source(0);
	const [insufficientPulse] = tween(insufficientPulseTarget, 0.1);
	const insufficientShakeTarget = source(0);
	const [insufficientShake] = tween(insufficientShakeTarget, 0.1);
	let insufficientPulseGeneration = 0;

	// One reveal state drives scale and position; generation guards stale stagger callbacks.
	const revealProgress = source(0);
	const hoverTarget = source(1);
	const [hoverScale] = tween(hoverTarget, 0.08);
	let wasOpen = false;
	let wasSlotAvailable = false;
	let previousDescending = descending();
	let revealGeneration = 0;
	let stopRevealFrame: (() => void) | undefined;
	lifecycle.add(() => stopRevealFrame?.());

	cleanup(() => { revealGeneration++; });

	effect(() => {
		const isOpen = open();
		const isDescending = descending();
		const slotAvailable = optionIndex < slots();
		const becameAvailable = slotAvailable && !wasSlotAvailable;
		const shouldAnimate =
			isOpen && slotAvailable && (!wasOpen || isDescending !== previousDescending || becameAvailable);

		wasOpen = isOpen;
		wasSlotAvailable = slotAvailable;
		previousDescending = isDescending;

		if (!isOpen || !slotAvailable) {
			revealGeneration++;
			stopRevealFrame?.();
			stopRevealFrame = undefined;
			revealProgress(0);
			hoverTarget(1);
			return;
		}

		if (shouldAnimate) {
			const generation = ++revealGeneration;
			stopRevealFrame?.();
			stopRevealFrame = undefined;
			// Reset immediately so sorting replays the exact same reveal as opening the panel.
			revealProgress(0);
			const visibleSlots = slots();
			const visualIndex = isDescending ? visibleSlots - 1 - optionIndex : optionIndex;
			const stagger = visibleSlots <= 1 ? 0 : (visualIndex / (visibleSlots - 1)) * 0.28;
			lifecycle.delay(stagger, () => {
				if (generation !== revealGeneration || !open() || optionIndex >= slots()) return;
				const startedAt = os.clock();
				stopRevealFrame = onFrame(() => {
					if (generation !== revealGeneration || !open() || optionIndex >= slots()) {
						stopRevealFrame?.();
						stopRevealFrame = undefined;
						return;
					}
					const alpha = math.clamp((os.clock() - startedAt) / 0.28, 0, 1);
					revealProgress(1 - math.pow(1 - alpha, 2));
					if (alpha >= 1) {
						revealProgress(1);
						stopRevealFrame?.();
						stopRevealFrame = undefined;
					}
				});
			});
		}
	});

	return create("Frame")({
		Name: `Rebirth${count}`,
		BackgroundTransparency: 1,
		Visible: () => optionIndex < slots(),
		LayoutOrder: () => (descending() ? REBIRTH_OPTIONS.size() - 1 - optionIndex : optionIndex) + 2,

		[0]: create("UIScale")({ Scale: () => backOut(revealProgress()) * hoverScale() }),

		[1]: create("Frame")({
			Name: "CardReveal",
			Size: UDim2.fromScale(1, 1),
			Position: () => UDim2.fromOffset(0, 8 * (1 - quintOut(math.clamp(revealProgress(), 0, 1)))),
			Rotation: () => (optionIndex % 2 === 0 ? -4 : 4) * (1 - backOut(revealProgress())),
			BackgroundTransparency: 1,
			[0]: create("Frame")({
			Name: "Card",
			Size: UDim2.fromScale(1, 1),
			BackgroundColor3: () =>
				affordable()
					? COLOR_READY
					: COLOR_WAIT.Lerp(Color3.fromRGB(255, 143, 143), insufficientPulse()),
			Rotation: insufficientShake,



			[0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
			[1]: create("UIStroke")({
				Color: () => Theme.colors.outline,
				Thickness: 4,
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			}),
			[2]: create("UIGradient")({
				Color: Theme.gradients.gloss,
				Rotation: 90,
			}),

			[3]: create("TextLabel")({
				Name: "Count",
				Size: new UDim2(1, 0, 0, 52),
				Position: UDim2.fromOffset(0, 8),
				BackgroundTransparency: 1,
				Text: `x${formatGrouped(count)}`,
				TextSize: 48,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				[0]: create("UIStroke")({
					Color: Theme.colors.textOutline,
					Thickness: 4,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
			[4]: create("TextLabel")({
				Name: "Caption",
				Size: new UDim2(1, 0, 0, 18),
				Position: UDim2.fromOffset(0, 58),
				BackgroundTransparency: 1,
				Text: count === 1 ? "REBIRTH" : "REBIRTHS",
				TextSize: 18,
				FontFace: Theme.fonts.bold,
				TextColor3: Color3.fromRGB(235, 238, 255),
			}),

			[5]: applyGemPriceGradient(Price({
				name: "GemReward",
				position: new UDim2(0.5, 0, 0, 97),
				icon: Assets.gem,
				value: () => `+${formatCompact(rebirthBatchGems(rebirths(), count, gemLevel(), ownsVip()))}`,
				height: 30,
				iconSize: 28,
				textSize: 25,
				fontFace: Theme.fonts.display,
				color: Color3.fromRGB(255, 255, 255),
				strokeColor: Color3.fromRGB(0, 40, 70),
				strokeThickness: 4,
			})),

			[7]: ProgressBar({
				size: new UDim2(1, -28, 0, 28),
				position: new UDim2(0.5, 0, 0, 124),
				anchorPoint: new Vector2(0.5, 0),
				fraction: progress,
				top: () => (affordable() ? Color3.fromRGB(150, 255, 150) : Color3.fromRGB(255, 225, 100)),
				bottom: () => (affordable() ? Color3.fromRGB(40, 190, 90) : Color3.fromRGB(255, 160, 30)),
				text: () => `${formatCompact(math.min(clicks(), cost()))} / ${formatCompact(cost())}`,
				textSize: 22,
			}),
				[8]: FeatureButton({
					name: "RebirthCardAction",
					size: UDim2.fromScale(1, 1),
					position: UDim2.fromScale(0.5, 0.5),
					anchorPoint: new Vector2(0.5, 0.5),
					faceTransparency: 1,
					lipHeight: 0,
					outlineThickness: 0,
					hoverScale: 1,
					pressScale: 1,
					onHoverChange: (hovered) => hoverTarget(hovered ? 1.06 : 1),
					onPressStart: () => hoverTarget(0.93),
					onPressEnd: () => hoverTarget(1.06),
					content: false,
					onClick: () => {
				if (affordable()) {
					RebirthController.fireRebirth(count);
				} else {
					insufficientPulseGeneration++;
					const generation = insufficientPulseGeneration;
					insufficientPulseTarget(1);
					lifecycle.delay(0.38, () => {
						if (generation === insufficientPulseGeneration) insufficientPulseTarget(0);
					});
					lifecycle.spawn(() => {
						for (const angle of [-5, 5, -4, 4, -2, 2, 0]) {
							if (generation !== insufficientPulseGeneration) return;
							insufficientShakeTarget(angle);
							task.wait(0.055);
						}
						if (generation === insufficientPulseGeneration) insufficientShakeTarget(0);
					});
				}
					},
				}),
			}),
			[1]: FeatureButton({
				name: "AutoRebirthSelected",
				zIndex: 2,
				size: UDim2.fromOffset(30, 30),
				position: new UDim2(1, -5, 0, 5),
				anchorPoint: new Vector2(0.5, 0.5),
				gradient: () => selectedCount() === count ? Theme.gradients.green : Theme.gradients.red,
				outlineColor: Theme.colors.outline,
				outlineThickness: Theme.sizes.strokeStrong,
				cornerRadius: 15,
				lipHeight: 0,
				hoverScale: 1.12,
				pressScale: 0.86,
				onClick: () => RebirthController.setAutoRebirthCount(count),
			}),
		}),
	});
}

/** Реберты: сетка кнопок на всё окно, со скроллом и отступами. */
export function RebirthPanel() {
	const lifecycle = new Connector();
	cleanup(() => lifecycle.dispose());
	let arrowScope = lifecycle.child();
	const arrowImage = create("ImageLabel")({
		Name: "Arrow",
		Size: UDim2.fromOffset(30, 30),
		Position: UDim2.fromScale(0.5, 0.5),
		AnchorPoint: new Vector2(0.5, 0.5),
		BackgroundTransparency: 1,
		Image: Assets.rebirthAscending,
		Rotation: 0,
		ScaleType: Enum.ScaleType.Fit,
		ZIndex: 2,
	}) as ImageLabel;
	const open = UiStore.isOpen("rebirth");
	const clicksSource = PlayerDataStore.getWhen<number>(open, ["Clicks"]);
	const rebirthsSource = PlayerDataStore.getWhen<number>(open, ["Rebirths"]);
	const slotsSource = PlayerDataStore.getWhen<number>(open, ["Upgrades", "RebirthSlots"]);
	const gemLevelSource = PlayerDataStore.getWhen<number>(open, ["Upgrades", "GemBoost"]);

	const clicks = () => clicksSource() ?? 0;
	const gemLevel = () => gemLevelSource() ?? 0;
	const rebirths = () => rebirthsSource() ?? 0;
	const slots = () => rebirthSlots(slotsSource() ?? 0);
	const autoRebirthSource = PlayerDataStore.getWhen<boolean>(open, ["AutoRebirth", "Enabled"]);
	const autoRebirthPriceSource = source<number | undefined>(undefined);
	const descendingSource = source(false);
	const selectedRebirthSource = PlayerDataStore.getWhen<number>(open, ["AutoRebirth", "RebirthCount"]);
	const gamePassesSource = PlayerDataStore.getWhen<Record<string, { Owned?: boolean }>>(open, ["GamePasses"]);
	const autoRebirth = () => autoRebirthSource() === true;
	const descending = () => descendingSource() === true;
	const selectedRebirth = () => selectedRebirthSource() ?? 0;
	const ownsAutoRebirth = () => gamePassesSource()?.["AutoRebirth"]?.Owned === true;
	const ownsVip = () => gamePassesSource()?.["VIP"]?.Owned === true;
	effect(() => {
		if (open() && autoRebirthPriceSource() === undefined) {
			PurchaseController.getGamePassPrice("AutoRebirth", (price) => autoRebirthPriceSource(price));
		}
	});

	const lockedHintRevealTarget = source(0);
	const [lockedHintReveal] = tween(lockedHintRevealTarget, 0.2);
	let lockedHintGeneration = 0;
	let lockedHintAlive = true;
	cleanup(() => {
		lockedHintAlive = false;
		lockedHintGeneration++;
	});
	effect(() => {
		const isOpen = open();
		const isVisible = slots() < REBIRTH_OPTIONS.size();
		if (!isOpen || !isVisible) {
			lockedHintGeneration++;
			lockedHintRevealTarget(0);
			return;
		}
		const generation = ++lockedHintGeneration;
		lockedHintRevealTarget(0);
		lifecycle.delay(0.5, () => {
			if (!lockedHintAlive || !open() || generation !== lockedHintGeneration || slots() >= REBIRTH_OPTIONS.size()) return;
			lockedHintRevealTarget(1);
		});
	});

	const cards: Record<number, Instance> = {
		[0]: create("UIGridLayout")({
			CellSize: UDim2.fromOffset(CARD_WIDTH, CARD_HEIGHT),
			CellPadding: UDim2.fromOffset(GAP, GAP),
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
			SortOrder: Enum.SortOrder.LayoutOrder,
		}),
		[1]: create("UIPadding")({
			PaddingTop: new UDim(0, 12),
			PaddingBottom: new UDim(0, 12),
			PaddingLeft: new UDim(0, 8),
			PaddingRight: new UDim(0, 8),
		}),
	};
	let order = 2;
	let optionIndex = 0;
	for (const count of REBIRTH_OPTIONS) {
		cards[order] = RebirthCard(count, optionIndex, rebirths, clicks, gemLevel, ownsVip, slots, selectedRebirth, descending, open);
		order++;
		optionIndex++;
	}

	// Подсказка вместо закрытых кнопок: ведёт к апгрейду
	cards[order] = create("Frame")({
		Name: "LockedHint",
		LayoutOrder: REBIRTH_OPTIONS.size() + 2,
		BackgroundTransparency: 1,
		Visible: () => slots() < REBIRTH_OPTIONS.size(),
		[0]: create("UIScale")({ Scale: () => backOut(lockedHintReveal()) }),
		[1]: create("Frame")({
			Name: "LockedHintContent",
			Size: UDim2.fromScale(1, 1),
			Position: () => UDim2.fromOffset(0, 8 * (1 - quintOut(math.clamp(lockedHintReveal(), 0, 1)))),
			Rotation: () => -4 * (1 - backOut(lockedHintReveal())),
			BackgroundColor3: Color3.fromRGB(30, 32, 58),
			BorderSizePixel: 0,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(90, 96, 150),
				Thickness: 3,
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			}),
			[2]: create("ImageLabel")({
				Size: UDim2.fromScale(0.7, 0.7),
				Position: UDim2.fromScale(0.5, 0.5),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Image: Assets.lock,
				ScaleType: Enum.ScaleType.Fit,
			}),
		}),
	});

	return Window({
		name: "RebirthPanel",
		title: "REBIRTH",
		size: UDim2.fromOffset(800, 600),
		visible: UiStore.isOpen("rebirth"),
		onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("rebirth"),
		children: [
			create("TextLabel")({
				Name: "Summary",
				Size: new UDim2(1, 0, 0, 36),
				Position: UDim2.fromOffset(0, 0),
				BackgroundTransparency: 1,
				RichText: true,
				Text: () =>
					`Rebirths <font color="#ffdc5a">${formatGrouped(rebirths())}</font>    Click power <font color="#78f0ff">${multiplierText(rebirths())}</font>`,
				TextSize: 28,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				[0]: create("UIStroke")({
					Color: Theme.colors.textOutline,
					Thickness: 3,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),

			create("Frame")({
				Name: "RebirthControls",
				Size: new UDim2(1, 0, 0, 44),
				Position: UDim2.fromOffset(0, 48),
				BackgroundTransparency: 1,

				[0]: create("TextLabel")({
					Name: "AutoRebirthLabel",
					Size: UDim2.fromOffset(150, 44),
					Position: UDim2.fromOffset(8, 0),
					BackgroundTransparency: 1,
					Text: "AUTO REBIRTH",
					TextSize: 24,
					FontFace: Theme.fonts.display,
					TextColor3: Color3.fromRGB(255, 255, 255),
					TextXAlignment: Enum.TextXAlignment.Left,
					[0]: create("UIStroke")({
						Color: Theme.colors.textOutline,
						Thickness: 3,
						LineJoinMode: Enum.LineJoinMode.Bevel,
					}),
				}),
				[1]: FeatureButton({
					name: "AutoRebirthButton",
					size: UDim2.fromOffset(100, 44),
					position: UDim2.fromOffset(170, 22),
					anchorPoint: new Vector2(0, 0.5),
					textSize: 24,
					// Blue = not bought yet (shows the Robux price), green = running, red = paused.
					gradient: () => !ownsAutoRebirth()
						? Theme.gradients.blue
						: autoRebirth() ? Theme.gradients.green : Theme.gradients.red,
					text: () => {
						if (ownsAutoRebirth()) return autoRebirth() ? "ON" : "OFF";
						const price = autoRebirthPriceSource();
						return `${Theme.symbols.robux} ${price !== undefined ? formatGrouped(price) : "-"}`;
					},
					onClick: () => {
						if (!ownsAutoRebirth()) PurchaseController.promptGamePass("AutoRebirth");
						else RebirthController.setAutoRebirth(!autoRebirth());
					},
				}),

				[2]: FeatureButton({
					name: "RebirthOrder",
					size: UDim2.fromOffset(40, 40),
					position: new UDim2(1, -28, 0, 22),
					anchorPoint: new Vector2(0.5, 0.5),
					gradient: new ColorSequence(Color3.fromRGB(75, 90, 140), Color3.fromRGB(40, 48, 85)),
					outlineColor: Theme.colors.outline,
					outlineThickness: 3,
					cornerRadius: 8,
					lipHeight: 4,
					hoverScale: 1.06,
					pressScale: 0.94,
					content: arrowImage,
					onClick: () => {
						const nextDescending = !descending();
						descendingSource(nextDescending);
						arrowScope.dispose();
						arrowScope = lifecycle.child();
						arrowScope.tween(
							arrowImage,
							new TweenInfo(0.26, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
							{ Rotation: nextDescending ? 180 : 0 },
						);
					},
				}),
			}),

			create("ScrollingFrame")({
				Name: "List",
				Size: new UDim2(1, 0, 1, -96),
				Position: UDim2.fromOffset(0, 104),
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				ScrollBarThickness: 8,
				ScrollBarImageColor3: Color3.fromRGB(120, 130, 180),
				CanvasSize: UDim2.fromScale(0, 0),
				AutomaticCanvasSize: Enum.AutomaticSize.Y,
				ScrollingDirection: Enum.ScrollingDirection.Y,
				VerticalScrollBarInset: Enum.ScrollBarInset.Always,
				...cards,
			}),
		],
	});
}