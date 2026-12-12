import { TweenService, UserInputService } from "@rbxts/services";
import { tween } from "client/ui/utils/tween";
import { cleanup, create, source, effect } from "@rbxts/vide";
import { RebirthController } from "client/controllers/RebirthController";
import { PurchaseController } from "client/controllers/PurchaseController";
import { ProgressBar } from "client/ui/components/ProgressBar";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Price } from "client/ui/components/Price";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { useButtonAnimation } from "client/ui/utils/buttonAnimation";
import {
	REBIRTH_OPTIONS,
	clickMultiplier,
	rebirthBatchCost,
	rebirthBatchGems,
} from "shared/config/Economy";
import { rebirthSlots } from "shared/config/Upgrades";
import { formatCompact, formatGrouped } from "shared/utils/FormatNumber";

const CARD_WIDTH = 220;
const CARD_HEIGHT = 170;
const GAP = 20;

const COLOR_READY = Color3.fromRGB(70, 200, 100);
const COLOR_WAIT = Color3.fromRGB(72, 78, 138);

function multiplierText(rebirths: number): string {
	return `x${formatGrouped(clickMultiplier(rebirths))}`;
}

function RebirthCard(
	count: number,
	optionIndex: number,
	rebirths: () => number,
	clicks: () => number,
	gemLevel: () => number,
	slots: () => number,
	selectedCount: () => number,
	descending: () => boolean,
	open: () => boolean,
) {
	const cost = () => rebirthBatchCost(rebirths(), count);
	const affordable = () => clicks() >= cost();
	const progress = () => math.clamp(clicks() / cost(), 0, 1);
	const selectedScale = create("UIScale")({ Scale: 1 }) as UIScale;
	let selectedTween: Tween | undefined;
	let selectedHovered = false;
	let selectedPressed = false;
	const animateSelected = (scale: number) => {
		selectedTween?.Cancel();
		selectedTween = TweenService.Create(
			selectedScale,
			new TweenInfo(Theme.motion.buttonAnimationDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Scale: scale },
		);
		selectedTween.Play();
	};
	const selectedInputEnded = UserInputService.InputEnded.Connect((input) => {
		if (!selectedPressed) return;
		if (input.UserInputType !== Enum.UserInputType.MouseButton1 && input.UserInputType !== Enum.UserInputType.Touch) return;
		selectedPressed = false;
		animateSelected(selectedHovered ? 1.12 : 1);
	});
	cleanup(() => {
		selectedInputEnded.Disconnect();
		selectedTween?.Cancel();
	});
	const insufficientPulseTarget = source(0);
	const [insufficientPulse] = tween(insufficientPulseTarget, 0.12, 0.65);
	const insufficientShakeTarget = source(0);
	const [insufficientShake] = tween(insufficientShakeTarget, 0.12, 0.65);
	let insufficientPulseGeneration = 0;

	// A single reveal driver controls both scale and position. Cancelling its
	// tween prevents stale stagger callbacks from overriding a newer transition.
	const revealDriver = new Instance("NumberValue");
	revealDriver.Value = 0;
	const reveal = source(0);
	const revealChanged = revealDriver.GetPropertyChangedSignal("Value").Connect(() => reveal(revealDriver.Value));
	let revealTween: Tween | undefined;
	const hoverTarget = source(1);
	const [hoverScale] = tween(hoverTarget, 0.09, 0.58);

	let wasOpen = false;
	let wasSlotAvailable = false;
	let previousDescending = descending();

	const stopReveal = () => {
		revealTween?.Cancel();
		revealTween = undefined;
	};
	cleanup(() => {
		stopReveal();
		revealChanged.Disconnect();
		revealDriver.Destroy();
	});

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
			stopReveal();
			revealDriver.Value = 0;
			reveal(0);
			hoverTarget(1);
			return;
		}

		if (shouldAnimate) {
			stopReveal();
			revealDriver.Value = 0;
			reveal(0);
			const visualIndex = isDescending ? slots() - 1 - optionIndex : optionIndex;
			const stagger = math.min(visualIndex * 0.035, 0.28);
			revealTween = TweenService.Create(
				revealDriver,
				new TweenInfo(0.22, Enum.EasingStyle.Quart, Enum.EasingDirection.Out, 0, false, stagger),
				{ Value: 1 },
			);
			revealTween.Play();
		}
	});

	return create("Frame")({
		Name: `Rebirth${count}`,
		BackgroundTransparency: 1,
		Visible: () => optionIndex < slots(),
		LayoutOrder: () => (descending() ? REBIRTH_OPTIONS.size() - 1 - optionIndex : optionIndex) + 2,

		[0]: create("UIScale")({ Scale: () => (0.9 + reveal() * 0.1) * hoverScale() }),

		[1]: create("Frame")({
			Name: "CardReveal",
			Size: UDim2.fromScale(1, 1),
			Position: () => UDim2.fromOffset(0, (1 - reveal()) * 14),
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
				Color: () => Color3.fromRGB(15, 16, 32),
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
					Color: Color3.fromRGB(20, 20, 30),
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

			[5]: Price({
				name: "GemReward",
				position: new UDim2(0.5, 0, 0, 97),
				icon: Assets.gem,
				value: () => `+${formatCompact(rebirthBatchGems(rebirths(), count, gemLevel()))}`,
				height: 30,
				iconSize: 28,
				textSize: 25,
				fontFace: Theme.fonts.display,
				color: Color3.fromRGB(130, 240, 255),
				strokeColor: Color3.fromRGB(0, 40, 70),
				strokeThickness: 4,
			}),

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
					content: create("Frame")({ Size: UDim2.fromScale(1, 1), BackgroundTransparency: 1 }),
					onClick: () => {
				if (affordable()) {
					RebirthController.fireRebirth(count);
				} else {
					insufficientPulseGeneration++;
					const generation = insufficientPulseGeneration;
					insufficientPulseTarget(1);
					task.delay(0.38, () => {
						if (generation === insufficientPulseGeneration) insufficientPulseTarget(0);
					});
					task.spawn(() => {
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
			[1]: create("Frame")({
				Name: "AutoRebirthSelected",
				Size: UDim2.fromOffset(30, 30),
				Position: new UDim2(1, -5, 0, 5),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				ZIndex: 20,
				[0]: selectedScale,
				[1]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[2]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: Theme.sizes.strokeStrong }),
				[3]: create("TextButton")({
					Name: "Button",
					Size: UDim2.fromScale(1, 1),
					Position: UDim2.fromScale(0.5, 0.5),
					AnchorPoint: new Vector2(0.5, 0.5),
					BackgroundColor3: Color3.fromRGB(255, 255, 255),
					BorderSizePixel: 0,
					AutoButtonColor: false,
					Text: "",
					ZIndex: 20,
					Activated: () => RebirthController.setAutoRebirthCount(count),
					MouseEnter: () => {
						selectedHovered = true;
						animateSelected(1.12);
					},
					MouseLeave: () => {
						selectedHovered = false;
						animateSelected(1);
					},
					InputBegan: (input: InputObject) => {
						if (input.UserInputType !== Enum.UserInputType.MouseButton1 && input.UserInputType !== Enum.UserInputType.Touch) return;
						selectedPressed = true;
						animateSelected(0.86);
					},
					[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
					[1]: create("UIGradient")({
						Color: () => selectedCount() === count ? Theme.gradients.green : Theme.gradients.red,
						Rotation: 90,
					}),
				}),
			}),
		}),
	});
}

/** Реберты: сетка кнопок на всё окно, со скроллом и отступами. */
export function RebirthPanel() {
	const orderButtonAnimation = useButtonAnimation(1.06, 0.94);
	const arrowDriver = new Instance("NumberValue");
	arrowDriver.Value = 0;
	const arrowRotation = source(0);
	const arrowChanged = arrowDriver.GetPropertyChangedSignal("Value").Connect(() => arrowRotation(arrowDriver.Value));
	let arrowTween: Tween | undefined;
	cleanup(() => {
		arrowTween?.Cancel();
		arrowChanged.Disconnect();
		arrowDriver.Destroy();
	});
	const open = UiStore.isOpen("rebirth");
	const clicksSource = PlayerDataStore.getWhen<number>(open, ["Clicks"]);
	const rebirthsSource = PlayerDataStore.getWhen<number>(open, ["Rebirths"]);
	const slotsSource = PlayerDataStore.getWhen<number>(open, ["Upgrades", "RebirthSlots"]);
	const gemLevelSource = PlayerDataStore.getWhen<number>(open, ["Upgrades", "GemBoost"]);

	const clicks = () => clicksSource() ?? 0;
	const gemLevel = () => gemLevelSource() ?? 0;
	const rebirths = () => rebirthsSource() ?? 0;
	const slots = () => rebirthSlots(slotsSource() ?? 0);
	const autoRebirthSource = PlayerDataStore.get<boolean>(["AutoRebirth", "Enabled"]);
	const autoRebirthPriceSource = source<number | undefined>(undefined);
	const descendingSource = source(false);
	const selectedRebirthSource = PlayerDataStore.get<number>(["AutoRebirth", "RebirthCount"]);
	const gamePassesSource = PlayerDataStore.get<Record<string, { Owned?: boolean }>>(["GamePasses"]);
	const autoRebirth = () => autoRebirthSource() === true;
	const descending = () => descendingSource() === true;
	const selectedRebirth = () => selectedRebirthSource() ?? 0;
	const ownsAutoRebirth = () => gamePassesSource()?.["AutoRebirth"]?.Owned === true;
	effect(() => {
		if (open() && autoRebirthPriceSource() === undefined) {
			PurchaseController.getGamePassPrice("AutoRebirth", (price) => autoRebirthPriceSource(price));
		}
	});

	const lockedHintAppearTarget = source(0);
	const [lockedHintScale] = tween(lockedHintAppearTarget, 0.18, 0.7);
	const lockedHintOffsetTarget = source(18);
	const [lockedHintOffset] = tween(lockedHintOffsetTarget, 0.18, 0.7);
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
			lockedHintAppearTarget(0);
			lockedHintOffsetTarget(18);
			return;
		}
		const generation = ++lockedHintGeneration;
		lockedHintAppearTarget(0);
		lockedHintOffsetTarget(18);
		task.delay(0.5, () => {
			if (!lockedHintAlive || !open() || generation !== lockedHintGeneration || slots() >= REBIRTH_OPTIONS.size()) return;
			lockedHintAppearTarget(1);
			lockedHintOffsetTarget(0);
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
		cards[order] = RebirthCard(count, optionIndex, rebirths, clicks, gemLevel, slots, selectedRebirth, descending, open);
		order++;
		optionIndex++;
	}

	// Подсказка вместо закрытых кнопок: ведёт к апгрейду
	cards[order] = create("Frame")({
		Name: "LockedHint",
		LayoutOrder: REBIRTH_OPTIONS.size() + 2,
		BackgroundTransparency: 1,
		Visible: () => slots() < REBIRTH_OPTIONS.size(),
		[0]: create("UIScale")({ Scale: lockedHintScale }),
		[1]: create("Frame")({
			Name: "LockedHintContent",
			Size: UDim2.fromScale(1, 1),
			Position: () => UDim2.fromOffset(0, lockedHintOffset()),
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
				LayoutOrder: 1,
				BackgroundTransparency: 1,
				RichText: true,
				Text: () =>
					`Rebirths <font color="#ffdc5a">${formatGrouped(rebirths())}</font>    Click power <font color="#78f0ff">${multiplierText(rebirths())}</font>`,
				TextSize: 28,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(20, 20, 30),
					Thickness: 4,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),

			create("Frame")({
				Name: "RebirthControls",
				Size: new UDim2(1, 0, 0, 44),
				LayoutOrder: 2,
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

				[2]: create("TextButton")({
					Name: "RebirthOrder",
					Size: UDim2.fromOffset(40, 40),
					Position: new UDim2(1, -28, 0, 22),
					AnchorPoint: new Vector2(0.5, 0.5),
					BackgroundColor3: Color3.fromRGB(255, 255, 255),
					BorderSizePixel: 0,
					Text: "",
					AutoButtonColor: false,
					ZIndex: 12,
					Activated: () => {
						const nextDescending = !descending();
						descendingSource(nextDescending);
						arrowTween?.Cancel();
						arrowTween = TweenService.Create(
							arrowDriver,
							new TweenInfo(0.26, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
							{ Value: nextDescending ? 180 : 0 },
						);
						arrowTween.Play();
					},
					MouseEnter: () => orderButtonAnimation.hover(),
					MouseLeave: () => orderButtonAnimation.idle(),
					MouseButton1Down: () => orderButtonAnimation.press(),
					MouseButton1Up: () => orderButtonAnimation.hover(),
					[0]: create("UIScale")({ Scale: orderButtonAnimation.scale }),
					[1]: create("UICorner")({ CornerRadius: new UDim(0, 8) }),
					[2]: create("UIStroke")({
						Color: Theme.colors.outline,
						Thickness: Theme.sizes.strokeStrong,
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
					}),
					[3]: create("UIGradient")({
						Color: new ColorSequence(Color3.fromRGB(75, 90, 140), Color3.fromRGB(40, 48, 85)),
						Rotation: 90,
					}),
					[4]: create("ImageLabel")({
						Name: "Arrow",
						Size: UDim2.fromOffset(30, 30),
						Position: UDim2.fromScale(0.5, 0.5),
						AnchorPoint: new Vector2(0.5, 0.5),
						BackgroundTransparency: 1,
						Image: Assets.rebirthAscending,
						Rotation: arrowRotation,
						ScaleType: Enum.ScaleType.Fit,
						ZIndex: 14,
					}),
				}),
			}),

			create("ScrollingFrame")({
				Name: "List",
				Size: new UDim2(1, 0, 1, -96),
				LayoutOrder: 3,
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