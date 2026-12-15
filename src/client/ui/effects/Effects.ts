import { TweenService } from "@rbxts/services";
import { cleanup, create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

const rng = new Random();
let layer: Frame | undefined;

const OUTLINE = Theme.colors.textOutline;

function getResponsiveScale(parent: Instance): number {
	let ancestor: Instance | undefined = parent;
	while (ancestor !== undefined && !ancestor.IsA("ScreenGui")) {
		ancestor = ancestor.Parent ?? undefined;
	}
	if (ancestor === undefined) return 1;
	const scale = ancestor.FindFirstChild("ResponsiveUiScale");
	return scale?.IsA("UIScale") ? math.max(scale.Scale, 0.01) : 1;
}

function track(instance: Instance, lifetime: number) {
	let finished = false;
	let thread: thread;
	const destroying = instance.Destroying.Connect(() => {
		if (!finished) task.cancel(thread);
		destroying.Disconnect();
	});
	thread = task.delay(lifetime, () => {
		finished = true;
		destroying.Disconnect();
		instance.Destroy();
	});
}

/** Слой поверх интерфейса, куда эффекты кладут временные элементы. */
export function EffectsLayer() {
	const frame = create("Frame")({
		Name: "Effects",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
	});

	layer = frame;
	cleanup(() => {
		if (layer === frame) layer = undefined;
	});

	return frame;
}

export const Effects = {
	/**
	 * Число, которое всплывает вверх и растворяется («+120»).
	 * priority: важная надпись (крит) — проходит даже когда слоты заняты
	 * потоком обычных чисел от кликов.
	 */
	floatText(text: string, position: UDim2, color: Color3, textSize = 40, priority = false) {
		if (layer === undefined) return;

		const stroke = create("UIStroke")({
			Color: OUTLINE,
			Thickness: 4,
			LineJoinMode: Enum.LineJoinMode.Bevel,
		});
		const label = create("TextLabel")({
			// Автоширина по тексту: фиксированные 320 px обрезали длинные суммы
			Size: UDim2.fromOffset(0, 60),
			AutomaticSize: Enum.AutomaticSize.X,
			Position: position,
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Text: text,
			TextSize: textSize,
			FontFace: Theme.fonts.display,
			TextColor3: color,
			TextXAlignment: Enum.TextXAlignment.Center,
			[0]: stroke,
		});
		label.Parent = layer;

		const info = new TweenInfo(0.8, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
		TweenService.Create(label, info, {
			Position: new UDim2(
				position.X.Scale,
				position.X.Offset + rng.NextInteger(-30, 30),
				position.Y.Scale,
				position.Y.Offset - 90,
			),
			TextTransparency: 1,
		}).Play();
		TweenService.Create(stroke, info, { Transparency: 1 }).Play();

		track(label, 0.85);
	},

	/** Перевод экранной позиции мыши/касания в координаты слоя эффектов. */
	screenPosition(position: Vector2, offset = Vector2.zero): UDim2 {
		if (layer === undefined) return UDim2.fromScale(0.5, 0.5);
		const scale = getResponsiveScale(layer);
		const origin = layer.AbsolutePosition;
		// AbsolutePosition is in screen pixels; effects are authored in design pixels.
		return UDim2.fromOffset(
			(position.X - origin.X) / scale + offset.X,
			(position.Y - origin.Y) / scale + offset.Y,
		);
	},

	/** Короткий белый полупрозрачный круг в точке клика. */
	clickRipple(position: UDim2) {
		if (layer === undefined) return;

		const ring = create("Frame")({
			Size: UDim2.fromOffset(38, 38),
			Position: position,
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BackgroundTransparency: 0.65,
			BorderSizePixel: 0,
			ZIndex: 0,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(255, 255, 255),
				Thickness: 8,
				Transparency: 0,
			}),
		});
		ring.Parent = layer;


		const duration = 0.3;
		const tween = new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
		TweenService.Create(ring, tween, {
			Size: UDim2.fromOffset(200, 200),
			BackgroundTransparency: 1,
		}).Play();
		const stroke = ring.FindFirstChildOfClass("UIStroke");
		if (stroke) TweenService.Create(stroke, tween, { Transparency: 1 }).Play();
		track(ring, duration + 0.05);

		// Яркие искры с коротким светящимся следом, разлетающиеся от клика.
		const particleCount = 10;
		for (let i = 0; i < particleCount; i++) {
			const angle = (math.pi * 2 * i) / particleCount + rng.NextNumber(-0.18, 0.18);
			const distance = rng.NextNumber(58, 96);
			const size = rng.NextInteger(8, 12);
			const particleDuration = rng.NextNumber(0.34, 0.48);
			const particle = create("Frame")({
				Size: UDim2.fromOffset(size, size * rng.NextNumber(1.25, 1.8)),
				Position: position,
				AnchorPoint: new Vector2(0.5, 0.5),
				Rotation: math.deg(angle) + 45,
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BackgroundTransparency: 0,
				BorderSizePixel: 0,
				ZIndex: 2,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("UIStroke")({
					Color: Color3.fromRGB(190, 240, 255),
					Thickness: 2,
					Transparency: 0.08,
				}),
			});
			particle.Parent = layer;

			const particleTween = new TweenInfo(particleDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
			TweenService.Create(particle, particleTween, {
				Position: new UDim2(
					position.X.Scale,
					position.X.Offset + math.cos(angle) * distance,
					position.Y.Scale,
					position.Y.Offset + math.sin(angle) * distance,
				),
				Size: UDim2.fromOffset(1, 1),
				BackgroundTransparency: 1,
			}).Play();
			const particleStroke = particle.FindFirstChildOfClass("UIStroke");
			if (particleStroke) TweenService.Create(particleStroke, particleTween, { Transparency: 1 }).Play();
			track(particle, particleDuration + 0.05);
		}
	},


	/** Белая вспышка по форме большой кнопки клика, без разлетающихся частиц. */
	clickButtonRipple(parent: GuiObject, buttonCenter: Vector2, buttonSize: Vector2) {
		const scale = getResponsiveScale(parent);
		const parentOrigin = parent.AbsolutePosition;
		const designButtonSize = buttonSize.div(scale);
		const designButtonCenter = buttonCenter.sub(parentOrigin).div(scale);
		const position = UDim2.fromOffset(designButtonCenter.X, designButtonCenter.Y);
		const overlay = create("Frame")({
			Size: UDim2.fromOffset(designButtonSize.X + 36, designButtonSize.Y + 36),
			Position: position,
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BackgroundTransparency: 0.28,
			BorderSizePixel: 0,
			Active: false,
			Selectable: false,
			ZIndex: 0,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 32) }),
		});
		overlay.Parent = parent;

		const duration = 0.48;
		TweenService.Create(overlay, new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Size: UDim2.fromOffset(designButtonSize.X + 76, designButtonSize.Y + 76),
			BackgroundTransparency: 1,
		}).Play();
		track(overlay, duration + 0.05);
	},

	/** Минималистичный текстовый popup для клика. */
	clickPopup(text: string, position: UDim2) {
		if (layer === undefined) return;

		const scale = create("UIScale")({ Scale: 0.62 });
		const stroke = create("UIStroke")({
			Color: OUTLINE,
			Thickness: 4,
			LineJoinMode: Enum.LineJoinMode.Bevel,
		});
		const label = create("TextLabel")({
			Size: UDim2.fromOffset(0, 64),
			AutomaticSize: Enum.AutomaticSize.X,
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Text: text,
			RichText: true,
			ZIndex: 2,
			TextSize: 46,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			TextXAlignment: Enum.TextXAlignment.Center,
			TextYAlignment: Enum.TextYAlignment.Center,
			[0]: stroke,
		});
		const container = create("Frame")({
			Size: UDim2.fromOffset(360, 72),
			Position: position,
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			ZIndex: 1,
			[0]: scale,
			[1]: label,
		});
		container.Parent = layer;

		const duration = 0.75;
		const info = new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
		TweenService.Create(scale, new TweenInfo(0.2, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Scale: 1.12 }).Play();
		task.delay(0.12, () => {
			if (scale.Parent === undefined) return;
			TweenService.Create(scale, new TweenInfo(0.12, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), { Scale: 1 }).Play();
		});
		TweenService.Create(container, info, {
			Position: new UDim2(position.X.Scale, position.X.Offset + rng.NextInteger(-10, 10), position.Y.Scale, position.Y.Offset - 54),
		}).Play();
		TweenService.Create(label, info, { TextTransparency: 1 }).Play();
		TweenService.Create(stroke, info, { Transparency: 1 }).Play();
		track(container, duration + 0.05);
	},

	/** Россыпь картинок (гемов) из точки: разлетаются, вращаются и тают. */
	burst(image: string, origin: UDim2, count: number) {
		if (layer === undefined) return;

		for (let i = 0; i < count; i++) {
			

			const angle = rng.NextNumber(0, math.pi * 2);
			const distance = rng.NextNumber(140, 380);
			const duration = rng.NextNumber(0.7, 1.1);

			const piece = create("ImageLabel")({
				Size: UDim2.fromOffset(52, 52),
				Position: origin,
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Image: image,
				ScaleType: Enum.ScaleType.Fit,
				Rotation: rng.NextInteger(-30, 30),
			});
			piece.Parent = layer;

			TweenService.Create(piece, new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
				Position: new UDim2(
					origin.X.Scale,
					origin.X.Offset + math.cos(angle) * distance,
					origin.Y.Scale,
					origin.Y.Offset + math.sin(angle) * distance - 60,
				),
				Rotation: rng.NextInteger(-300, 300),
				ImageTransparency: 1,
			}).Play();

			track(piece, duration + 0.05);
		}
	},


	/** Gems pop in from the left, arc across the screen, then snap into the HUD icon. */
	gemReward(image: string, count: number) {
		if (layer === undefined) return;

		let screenGui: Instance | undefined = layer;
		while (screenGui !== undefined && !screenGui.IsA("ScreenGui")) {
			screenGui = screenGui.Parent ?? undefined;
		}
		if (screenGui === undefined) return;

		const currencies = screenGui.FindFirstChild("CurrenciesHud", true);
		const gemsRow = currencies?.FindFirstChild("GemsRow");
		const gemIcon = gemsRow?.FindFirstChild("Icon");
		if (!gemIcon || !gemIcon.IsA("GuiObject")) return;

		const total = math.clamp(math.floor(count), 1, 18);
		for (let i = 0; i < total; i++) {
			task.delay(i * 0.075, () => {
				const parent = layer;
				if (!parent || !parent.Parent || !gemIcon.Parent) return;

				const start = UDim2.fromScale(rng.NextNumber(0.035, 0.2), rng.NextNumber(0.16, 0.84));
				const piece = create("ImageLabel")({
					Name: "GemRewardParticle",
					Size: UDim2.fromOffset(0, 0),
					Position: start,
					AnchorPoint: new Vector2(0.5, 0.5),
					BackgroundTransparency: 1,
					Image: image,
					ImageTransparency: 1,
					ScaleType: Enum.ScaleType.Fit,
					Rotation: rng.NextInteger(-28, 28),
					ZIndex: 20,
				});
				piece.Parent = parent;

				// A quick overshoot and settle gives each gem a more tactile entrance.
				const appear = TweenService.Create(piece, new TweenInfo(0.22, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
					Size: UDim2.fromOffset(82, 82),
					ImageTransparency: 0,
					Rotation: rng.NextInteger(-12, 12),
				});
				appear.Play();
				let appearConnection: RBXScriptConnection;
				appearConnection = appear.Completed.Connect(() => {
					appearConnection.Disconnect();
					appear.Destroy();
					if (piece.Parent !== parent || !gemIcon.Parent) return;

					const settle = TweenService.Create(piece, new TweenInfo(0.1, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
						Size: UDim2.fromOffset(68, 68),
					});
					settle.Play();
					settle.Completed.Once(() => settle.Destroy());

					task.delay(0.1, () => {
						if (piece.Parent !== parent || !gemIcon.Parent) return;
						const iconCenter = gemIcon.AbsolutePosition.add(gemIcon.AbsoluteSize.div(2));
						const destination = Effects.screenPosition(iconCenter);
						const startX = piece.Position.X.Scale * parent.AbsoluteSize.X + piece.Position.X.Offset;
						const startY = piece.Position.Y.Scale * parent.AbsoluteSize.Y + piece.Position.Y.Offset;
						const endX = destination.X.Scale * parent.AbsoluteSize.X + destination.X.Offset;
						const endY = destination.Y.Scale * parent.AbsoluteSize.Y + destination.Y.Offset;
						const arc = UDim2.fromOffset(
							(startX + endX) / 2 + rng.NextInteger(-70, 70),
						(startY + endY) / 2 - rng.NextInteger(90, 170),
						);
						const arcPosition = Effects.screenPosition(new Vector2(
							(parent.AbsolutePosition.X + arc.X.Offset),
							(parent.AbsolutePosition.Y + arc.Y.Offset),
						));
						const firstLeg = TweenService.Create(piece, new TweenInfo(0.3, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
							Position: arcPosition,
						Rotation: piece.Rotation + rng.NextInteger(100, 190),
						Size: UDim2.fromOffset(58, 58),
					});
						firstLeg.Play();
						let firstConnection: RBXScriptConnection;
						firstConnection = firstLeg.Completed.Connect(() => {
							firstConnection.Disconnect();
							firstLeg.Destroy();
							if (piece.Parent !== parent || !gemIcon.Parent) return;

							const currentIconCenter = gemIcon.AbsolutePosition.add(gemIcon.AbsoluteSize.div(2));
							const finalDestination = Effects.screenPosition(currentIconCenter);
							const finalLeg = TweenService.Create(piece, new TweenInfo(0.3, Enum.EasingStyle.Quint, Enum.EasingDirection.In), {
								Position: finalDestination,
							Size: UDim2.fromOffset(18, 18),
							Rotation: piece.Rotation + rng.NextInteger(180, 300),
							ImageTransparency: 1,
							});
							finalLeg.Play();
							finalLeg.Completed.Once(() => {
								finalLeg.Destroy();
								if (piece.Parent) piece.Destroy();
							});
						});
					});
				});
			});
		}
	},

	/** Быстрая белая вспышка на весь экран. */
	flash() {
		if (layer === undefined) return;

		const overlay = create("Frame")({
			Size: UDim2.fromScale(3, 3),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BackgroundTransparency: 0.7,
			BorderSizePixel: 0,
		});
		overlay.Parent = layer;

		TweenService.Create(overlay, new TweenInfo(0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			BackgroundTransparency: 1,
		}).Play();

		track(overlay, 0.5);
	},

	/** Большая надпись по центру: вылетает с отскоком, висит и сжимается. */
	banner(title: string, subtitle: string) {
		if (layer === undefined) return;

		const scale = create("UIScale")({ Scale: 0 });
		const frame = create("Frame")({
			Size: UDim2.fromOffset(900, 170),
			Position: new UDim2(0.5, 0, 0.5, -150),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			ZIndex: 1,

			[0]: scale,

			[1]: create("TextLabel")({
				Size: new UDim2(1, 0, 0, 100),
				BackgroundTransparency: 1,
				Text: title,
				TextSize: 88,
				ZIndex: 2,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				[0]: create("UIGradient")({
					Color: new ColorSequence(Color3.fromRGB(255, 245, 130), Color3.fromRGB(255, 150, 30)),
					Rotation: 90,
				}),
				[1]: create("UIStroke")({
					Color: Color3.fromRGB(70, 35, 0),
					Thickness: 8,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),

			[2]: create("TextLabel")({
				Size: new UDim2(1, 0, 0, 56),
				Position: UDim2.fromOffset(0, 104),
				BackgroundTransparency: 1,
				Text: subtitle,
				TextSize: 44,
				ZIndex: 2,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(130, 240, 255),

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(0, 40, 70),
					Thickness: 5,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
		});
		frame.Parent = layer;

		TweenService.Create(scale, new TweenInfo(0.4, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
			Scale: 1,
		}).Play();
		task.delay(1.6, () => {
			if (scale.Parent === undefined) return;
			TweenService.Create(scale, new TweenInfo(0.3, Enum.EasingStyle.Quad, Enum.EasingDirection.In), {
				Scale: 0,
			}).Play();
		});

		track(frame, 2);
	},
};
