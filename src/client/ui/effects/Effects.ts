import { TweenService } from "@rbxts/services";
import { cleanup, create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

const rng = new Random();
const MAX_ALIVE = 30;
/** Сколько крупных надписей (крит) пускаем сверх общего лимита. */
const PRIORITY_HEADROOM = 4;

let layer: Frame | undefined;
let alive = 0;
let alivePopups = 0;
const MAX_ALIVE_POPUPS = 60;

const OUTLINE = Theme.colors.textOutline;

function track(instance: Instance, lifetime: number) {
	alive++;
	task.delay(lifetime, () => {
		alive--;
		instance.Destroy();
	});
}

/** Слой поверх интерфейса, куда эффекты кладут временные элементы. */
export function EffectsLayer() {
	const frame = create("Frame")({
		Name: "Effects",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		ZIndex: 50,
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
		if (!priority && alive >= MAX_ALIVE) return;
		if (priority && alive >= MAX_ALIVE + PRIORITY_HEADROOM) return;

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
	screenPosition(position: Vector2, offsetY = 0): UDim2 {
		if (layer === undefined) return UDim2.fromScale(0.5, 0.5);
		const size = layer.AbsoluteSize;
		const origin = layer.AbsolutePosition;
		return UDim2.fromScale(
			math.clamp((position.X - origin.X) / math.max(size.X, 1), 0, 1),
			math.clamp((position.Y - origin.Y) / math.max(size.Y, 1), 0, 1),
		).add(new UDim2(0, 0, 0, offsetY));
	},

	/** Короткий белый полупрозрачный круг в точке клика. */
	clickRipple(position: UDim2) {
		if (layer === undefined || alive >= MAX_ALIVE * 2) return;

		const ring = create("Frame")({
			Size: UDim2.fromOffset(24, 24),
			Position: position,
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BackgroundTransparency: 0.62,
			BorderSizePixel: 0,
			ZIndex: 50,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(255, 255, 255),
				Thickness: 3,
				Transparency: 0.08,
			}),
		});
		ring.Parent = layer;

		// Редкие аккуратные лучи равномерно расходятся из центра клика.
		const rayCount = 8;
		const angleOffset = rng.NextNumber(0, math.pi * 2);
		for (let i = 0; i < rayCount; i++) {
			const angle = angleOffset + (math.pi * 2 * i) / rayCount + math.rad(rng.NextInteger(-7, 7));
			const length = rng.NextInteger(46, 78);
			const width = rng.NextInteger(3, 5);
			const rotation = math.deg(angle) - 90;
			const ray = create("Frame")({
				Size: UDim2.fromOffset(width, 0),
				Position: position,
				// Нижняя грань каждого луча закреплена ровно в точке клика.
				AnchorPoint: new Vector2(0.5, 1),
				Rotation: rotation,
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				ZIndex: 51,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			});
			ray.Parent = layer;

			const delay = rng.NextNumber(0, 0.045);
			const growDuration = rng.NextNumber(0.13, 0.19);
			const fadeDuration = rng.NextNumber(0.17, 0.23);
			task.delay(delay, () => {
				if (ray.Parent === undefined) return;
				TweenService.Create(ray, new TweenInfo(growDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
					Size: UDim2.fromOffset(width, length),
					BackgroundTransparency: rng.NextNumber(0.28, 0.4),
				}).Play();
				task.delay(growDuration * 0.7, () => {
					if (ray.Parent === undefined) return;
					TweenService.Create(ray, new TweenInfo(fadeDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.In), {
						Size: UDim2.fromOffset(1, length * 0.72),
						BackgroundTransparency: 1,
					}).Play();
				});
			});
			track(ray, delay + growDuration * 0.7 + fadeDuration + 0.05);
		}

		// Короткая вспышка в самой точке нажатия связывает лучи в один эффект.
		const core = create("Frame")({
			Size: UDim2.fromOffset(5, 5),
			Position: position,
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BackgroundTransparency: 0.12,
			BorderSizePixel: 0,
			ZIndex: 52,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		});
		core.Parent = layer;
		const coreDuration = 0.2;
		TweenService.Create(core, new TweenInfo(coreDuration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Size: UDim2.fromOffset(24, 24),
			BackgroundTransparency: 1,
		}).Play();
		track(core, coreDuration + 0.05);

		const duration = 0.46;
		const tween = new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
		TweenService.Create(ring, tween, {
			Size: UDim2.fromOffset(180, 180),
			BackgroundTransparency: 1,
		}).Play();
		const stroke = ring.FindFirstChildOfClass("UIStroke");
		if (stroke) TweenService.Create(stroke, tween, { Transparency: 1, Thickness: 1 }).Play();
		track(ring, duration + 0.05);
	},

	/** Минималистичный текстовый popup для клика. */
	clickPopup(text: string, position: UDim2) {
		if (layer === undefined || alivePopups >= MAX_ALIVE_POPUPS) return;
		alivePopups++;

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
			ZIndex: 52,
			[0]: scale,
			[1]: label,
		});
		container.Parent = layer;

		const duration = 0.75;
		const info = new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
		TweenService.Create(scale, new TweenInfo(0.2, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Scale: 1.12 }).Play();
		task.delay(0.12, () => {
			TweenService.Create(scale, new TweenInfo(0.12, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), { Scale: 1 }).Play();
		});
		TweenService.Create(container, info, {
			Position: new UDim2(position.X.Scale, position.X.Offset + rng.NextInteger(-10, 10), position.Y.Scale, position.Y.Offset - 54),
		}).Play();
		TweenService.Create(label, info, { TextTransparency: 1 }).Play();
		TweenService.Create(stroke, info, { Transparency: 1 }).Play();
		track(container, duration + 0.05);
		task.delay(duration + 0.05, () => {
			alivePopups--;
		});
	},

	/** Россыпь картинок (гемов) из точки: разлетаются, вращаются и тают. */
	burst(image: string, origin: UDim2, count: number) {
		if (layer === undefined) return;

		for (let i = 0; i < count; i++) {
			if (alive >= MAX_ALIVE * 2) return;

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

			[0]: scale,

			[1]: create("TextLabel")({
				Size: new UDim2(1, 0, 0, 100),
				BackgroundTransparency: 1,
				Text: title,
				TextSize: 88,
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
			TweenService.Create(scale, new TweenInfo(0.3, Enum.EasingStyle.Quad, Enum.EasingDirection.In), {
				Scale: 0,
			}).Play();
		});

		track(frame, 2);
	},
};
