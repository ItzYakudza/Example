import { TweenService } from "@rbxts/services";
import { cleanup, create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

const rng = new Random();
const MAX_ALIVE = 30;
/** Сколько крупных надписей (крит) пускаем сверх общего лимита. */
const PRIORITY_HEADROOM = 4;

let layer: Frame | undefined;
let alive = 0;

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

	/** Монетка с числом: короткий pop-in, затем плавный подъём и растворение. */
	clickPopup(text: string, position: UDim2, crit = false) {
		if (layer === undefined || alive >= MAX_ALIVE) return;

		const scale = create("UIScale")({ Scale: 0.45 });
		const shadow = create("Frame")({
			Size: UDim2.fromOffset(88, 88),
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(45, 29, 20),
			BorderSizePixel: 0,
			ZIndex: 2,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({ Color: Color3.fromRGB(255, 239, 174), Thickness: 3 }),
			[2]: create("Frame")({
				Size: UDim2.fromOffset(78, 78),
				Position: UDim2.fromScale(0.5, 0.5),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundColor3: Color3.fromRGB(255, 190, 48),
				BorderSizePixel: 0,
				ZIndex: 3,
				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				[1]: create("UIGradient")({
					Color: new ColorSequence(Color3.fromRGB(255, 238, 126), Color3.fromRGB(255, 153, 35)),
					Rotation: 45,
				}),
				[2]: create("UIStroke")({ Color: Color3.fromRGB(194, 104, 27), Thickness: 2 }),
				[3]: create("TextLabel")({
					Size: UDim2.fromScale(0.9, 0.82),
					Position: UDim2.fromScale(0.5, 0.53),
					AnchorPoint: new Vector2(0.5, 0.5),
					BackgroundTransparency: 1,
					Text: text,
					TextScaled: true,
					FontFace: Theme.fonts.display,
					TextColor3: Color3.fromRGB(255, 255, 255),
					TextXAlignment: Enum.TextXAlignment.Center,
					TextYAlignment: Enum.TextYAlignment.Center,
					ZIndex: 4,
					[0]: create("UIStroke")({ Color: Color3.fromRGB(112, 58, 20), Thickness: 2.5, LineJoinMode: Enum.LineJoinMode.Bevel }),
				}),
				[4]: create("Frame")({
					Size: UDim2.fromOffset(34, 7),
					Position: UDim2.fromScale(0.5, 0.14),
					AnchorPoint: new Vector2(0.5, 0.5),
					BackgroundColor3: Color3.fromRGB(255, 255, 255),
					BackgroundTransparency: 0.48,
					BorderSizePixel: 0,
					ZIndex: 5,
					[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
				}),
			}),
		});
		const face = shadow.FindFirstChildOfClass("Frame")!;
		const number = face.FindFirstChildOfClass("TextLabel")!;
		const outline = number.FindFirstChildOfClass("UIStroke")!;
		const ring = shadow.FindFirstChildOfClass("UIStroke")!;
		const children: Instance[] = [shadow];
		let critLabel: TextLabel | undefined;
		if (crit) {
			critLabel = create("TextLabel")({
				Size: UDim2.fromOffset(112, 30),
				Position: UDim2.fromScale(0.5, 0.08),
				AnchorPoint: new Vector2(0.5, 0.5),
				BackgroundTransparency: 1,
				Text: "CRIT!",
				TextSize: 27,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 73, 78),
				TextXAlignment: Enum.TextXAlignment.Center,
				ZIndex: 6,
				[0]: create("UIStroke")({ Color: Color3.fromRGB(35, 18, 25), Thickness: 4, LineJoinMode: Enum.LineJoinMode.Bevel }),
			});
			children.push(critLabel);
		}
		const container = create("Frame")({
			Size: UDim2.fromOffset(124, crit ? 116 : 96),
			Position: position,
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			ZIndex: 50,
			[0]: scale,
		});
		for (const child of children) child.Parent = container;
		container.Parent = layer;

		const duration = 0.68;
		const info = new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
		TweenService.Create(scale, new TweenInfo(0.24, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Scale: 1 }).Play();
		TweenService.Create(container, info, {
			Position: new UDim2(position.X.Scale, position.X.Offset + rng.NextInteger(-14, 14), position.Y.Scale, position.Y.Offset - 64),
		}).Play();
		TweenService.Create(shadow, info, { BackgroundTransparency: 1 }).Play();
		TweenService.Create(face, info, { BackgroundTransparency: 1 }).Play();
		TweenService.Create(ring, info, { Transparency: 1 }).Play();
		const faceStroke = face.FindFirstChildOfClass("UIStroke");
		if (faceStroke) TweenService.Create(faceStroke, info, { Transparency: 1 }).Play();
		TweenService.Create(number, info, { TextTransparency: 1 }).Play();
		TweenService.Create(outline, info, { Transparency: 1 }).Play();
		const shine = face.FindFirstChild("Frame");
		if (shine?.IsA("Frame")) TweenService.Create(shine, info, { BackgroundTransparency: 1 }).Play();
		if (critLabel) {
			TweenService.Create(critLabel, info, { TextTransparency: 1 }).Play();
			const critStroke = critLabel.FindFirstChildOfClass("UIStroke");
			if (critStroke) TweenService.Create(critStroke, info, { Transparency: 1 }).Play();
		}
		track(container, duration + 0.05);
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
