import { onFrame } from "client/ui/utils/frameLoop";
import { Connector } from "shared/Connector";
import { cleanup, create } from "@rbxts/vide";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";

const rng = new Random();
let layer: Frame | undefined;
let layerLifecycle: Connector | undefined;
const pickups = new Map<string, Connector>();

function createEffectScope(): Connector {
	return layerLifecycle?.child() ?? new Connector();
}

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

function track(instance: Instance, lifetime: number, scope = createEffectScope()): Connector {
	scope.once(instance.Destroying, () => scope.dispose());
	scope.delay(lifetime, () => {
		if (instance.Parent) instance.Destroy();
		scope.dispose();
	});
	return scope;
}

interface GuiEffectLayer {
	root: Frame;
	scope: Connector;
}

const guiEffectLayers = new Map<ScreenGui, GuiEffectLayer>();

function getAncestorScreenGui(target: Instance): ScreenGui | undefined {
	let current: Instance | undefined = target;
	while (current !== undefined) {
		if (current.IsA("ScreenGui")) return current;
		current = current.Parent ?? undefined;
	}
	return undefined;
}

function getGuiEffectLayer(gui: ScreenGui): GuiEffectLayer {
	const existing = guiEffectLayers.get(gui);
	if (existing && existing.root.Parent === gui) return existing;
	existing?.scope.dispose();

	const root = new Instance("Frame");
	root.Name = "UiEffects";
	root.Size = UDim2.fromScale(1, 1);
	root.BackgroundTransparency = 1;
	root.BorderSizePixel = 0;
	root.Active = false;
	root.Interactable = false;
	root.Selectable = false;
	root.ZIndex = 10;

	const scope = new Connector();
	scope.instance(root);
	const entry = { root, scope };
	guiEffectLayers.set(gui, entry);
	root.Parent = gui;
	scope.once(gui.Destroying, () => {
		guiEffectLayers.delete(gui);
		scope.dispose();
	});
	return entry;
}

function isTargetVisible(target: GuiObject, gui: ScreenGui): boolean {
	let current: Instance | undefined = target;
	while (current !== undefined) {
		if (current.IsA("GuiObject") && !current.Visible) return false;
		if (current.IsA("ScreenGui") && !current.Enabled) return false;
		if (current === gui) return true;
		current = current.Parent ?? undefined;
	}
	return false;
}

/** Слой поверх интерфейса, куда эффекты кладут временные элементы. */
export function EffectsLayer() {
	const frame = create("Frame")({
		Name: "Effects",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
	});

	layer = frame;
	const scope = new Connector();
	layerLifecycle = scope;
	cleanup(() => {
		scope.dispose();
		if (layer === frame) {
			layer = undefined;
			layerLifecycle = undefined;
		}
	});

	return frame;
}

export const Effects = {
	/**
	 * Plays a clipped shine over a GuiObject without parenting anything into its layout.
	 * The effect follows the target's absolute bounds and is cleaned up with the target.
	 */
	shine(target: GuiObject, options: { duration?: number; delay?: number } = {}): () => void {
		const gui = getAncestorScreenGui(target);
		if (!gui) return () => {};

		const guiLayer = getGuiEffectLayer(gui);
		const scope = guiLayer.scope.child();
		const clip = new Instance("Frame");
		clip.Name = "ShineClip";
		clip.AnchorPoint = Vector2.zero;
		clip.BackgroundTransparency = 1;
		clip.BorderSizePixel = 0;
		clip.ClipsDescendants = true;
		clip.Active = false;
		clip.Interactable = false;
		clip.Selectable = false;
		clip.Visible = false;
		clip.ZIndex = 10;
		scope.instance(clip);

		const shine = new Instance("Frame");
		shine.Name = "Shine";
		shine.Size = new UDim2(0.42, 0, 1, 0);
		shine.Position = UDim2.fromScale(-0.5, 0.5);
		shine.AnchorPoint = new Vector2(0.5, 0.5);
		shine.Rotation = 0;
		shine.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		shine.BackgroundTransparency = 0.72;
		shine.BorderSizePixel = 0;
		shine.Active = false;
		shine.Interactable = false;
		shine.Selectable = false;
		shine.ZIndex = 10;
		const gradient = new Instance("UIGradient");
		gradient.Rotation = 18;
		gradient.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 1),
			new NumberSequenceKeypoint(0.5, 0.18),
			new NumberSequenceKeypoint(1, 1),
		]);
		gradient.Parent = shine;
		shine.Parent = clip;

		let started = false;
		const sync = () => {
			if (!target.Parent || !target.IsDescendantOf(gui)) {
				clip.Visible = false;
				return;
			}
			const scale = getResponsiveScale(guiLayer.root);
			const origin = guiLayer.root.AbsolutePosition;
			const position = target.AbsolutePosition.sub(origin).div(scale);
			const size = target.AbsoluteSize.div(scale);
			clip.Position = UDim2.fromOffset(position.X, position.Y);
			clip.Size = UDim2.fromOffset(size.X, size.Y);
			clip.Rotation = target.AbsoluteRotation;

			const visible = size.X > 0 && size.Y > 0 && isTargetVisible(target, gui);
			if (!visible) {
				clip.Visible = false;
				return;
			}

			// Align while hidden; begin the sweep only after the overlay has reached its visible position.
			if (!started) {
				clip.Visible = false;
				started = true;
				clip.Visible = true;
				scope.tween(
					shine,
					new TweenInfo(
						options.duration ?? 1.35,
						Enum.EasingStyle.Sine,
						Enum.EasingDirection.InOut,
						-1,
						false,
						options.delay ?? 0.1,
					),
				{ Position: UDim2.fromScale(1.5, 0.5) },
				);
				return;
			}
			clip.Visible = true;
		};

		scope.connect(target.GetPropertyChangedSignal("AbsolutePosition"), sync);
		scope.connect(target.GetPropertyChangedSignal("AbsoluteSize"), sync);
		scope.connect(target.GetPropertyChangedSignal("AbsoluteRotation"), sync);
		scope.connect(target.GetPropertyChangedSignal("Visible"), sync);
		scope.connect(target.AncestryChanged, sync);
		scope.connect(gui.GetPropertyChangedSignal("Enabled"), sync);

		let ancestor: Instance | undefined = target.Parent ?? undefined;
		while (ancestor !== undefined && ancestor !== gui) {
			if (ancestor.IsA("GuiObject")) {
				scope.connect(ancestor.GetPropertyChangedSignal("Visible"), sync);
			}
			ancestor = ancestor.Parent ?? undefined;
		}
		scope.once(target.Destroying, () => scope.dispose());

		// Measure and position before attaching the effect to the visible layer.
		sync();
		clip.Parent = guiLayer.root;
		return () => scope.dispose();
	},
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
		const scope = track(label, 0.85);
		scope.tween(label, info, {
			Position: new UDim2(
				position.X.Scale,
				position.X.Offset + rng.NextInteger(-30, 30),
				position.Y.Scale,
				position.Y.Offset - 90,
			),
			TextTransparency: 1,
		});
		scope.tween(stroke, info, { Transparency: 1 });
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
		const ringScope = track(ring, duration + 0.05);
		ringScope.tween(ring, tween, {
			Size: UDim2.fromOffset(200, 200),
			BackgroundTransparency: 1,
		});
		const stroke = ring.FindFirstChildOfClass("UIStroke");
		if (stroke) ringScope.tween(stroke, tween, { Transparency: 1 });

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
			const particleScope = track(particle, particleDuration + 0.05);
			particleScope.tween(particle, particleTween, {
				Position: new UDim2(
					position.X.Scale,
					position.X.Offset + math.cos(angle) * distance,
					position.Y.Scale,
					position.Y.Offset + math.sin(angle) * distance,
				),
				Size: UDim2.fromOffset(1, 1),
				BackgroundTransparency: 1,
			});
			const particleStroke = particle.FindFirstChildOfClass("UIStroke");
			if (particleStroke) particleScope.tween(particleStroke, particleTween, { Transparency: 1 });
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
		const scope = track(overlay, duration + 0.05);
		scope.tween(overlay, new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Size: UDim2.fromOffset(designButtonSize.X + 76, designButtonSize.Y + 76),
			BackgroundTransparency: 1,
		});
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
		const scope = track(container, duration + 0.05);
		scope.tween(scale, new TweenInfo(0.2, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Scale: 1.12 });
		scope.delay(0.12, () => {
			if (scale.Parent === undefined) return;
			scope.tween(scale, new TweenInfo(0.12, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), { Scale: 1 });
		});
		scope.tween(container, info, {
			Position: new UDim2(position.X.Scale, position.X.Offset + rng.NextInteger(-10, 10), position.Y.Scale, position.Y.Offset - 54),
		});
		scope.tween(label, info, { TextTransparency: 1 });
		scope.tween(stroke, info, { Transparency: 1 });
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

			const scope = track(piece, duration + 0.05);
			scope.tween(piece, new TweenInfo(duration, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
				Position: new UDim2(
					origin.X.Scale,
					origin.X.Offset + math.cos(angle) * distance,
					origin.Y.Scale,
					origin.Y.Offset + math.sin(angle) * distance - 60,
				),
				Rotation: rng.NextInteger(-300, 300),
				ImageTransparency: 1,
			});
		}
	},


	/** Scatter gems from the play area, then pull them into the counter in a short cascade. */
	gemReward(image: string, count: number, row: "GemsRow" | "ShardsRow" = "GemsRow") {
		const parent = layer;
		if (!parent || count <= 0 || pickups.get(row)?.isConnected()) return;
		const gui = getAncestorScreenGui(parent);
		const currencies = gui?.FindFirstChild("CurrenciesHud", true);
		const icon = currencies?.FindFirstChild(row)?.FindFirstChild("Icon");
		if (!gui || !icon || !icon.IsA("GuiObject") || !isTargetVisible(icon, gui)) return;

		const scope = createEffectScope();
		pickups.set(row, scope);
		scope.add(() => {
			if (pickups.get(row) === scope) pickups.delete(row);
		});

		const total = row === "ShardsRow" ? 2 : count >= 100 ? 5 : count >= 10 ? 4 : 3;
		const scatterDuration = 0.32;
		const flightDuration = 0.42;
		const sparkleDuration = 0.24;
		const stagger = 0.065;
		const phase = rng.NextNumber(0, 2 * math.pi);
		const pieces = new Array<{
			gem: ImageLabel;
			offset: Vector2;
			tilt: number;
			size: number;
			departure: number;
		}>();

		// Keep the pickup above reward windows that cover the middle of the play area.
		const pickup = scope.instance(create("Frame")({
			Name: "GemPickup",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Interactable: false,
			ZIndex: Theme.layers.overlays,
		}));
		pickup.Parent = gui;
		const sparkle = create("ImageLabel")({
			Name: "CollectSparkle",
			AnchorPoint: new Vector2(0.5, 0.5),
			Size: UDim2.fromOffset(0, 0),
			BackgroundTransparency: 1,
			Image: Assets.shinyStar,
			ZIndex: 2,
		});
		sparkle.Parent = pickup;

		for (let i = 0; i < total; i++) {
			const angle = phase + (i * 2 * math.pi) / total + rng.NextNumber(-0.2, 0.2);
			const radius = row === "ShardsRow" ? 60 : rng.NextNumber(112, 174);
			const gem = create("ImageLabel")({
				Name: "GemRewardParticle",
				AnchorPoint: new Vector2(0.5, 0.5),
				Size: UDim2.fromOffset(0, 0),
				BackgroundTransparency: 1,
				Image: image,
				ScaleType: Enum.ScaleType.Fit,
			});
			gem.Parent = pickup;
			pieces.push({
				gem,
				offset: new Vector2(math.cos(angle) * radius, math.sin(angle) * radius * 0.65),
				tilt: rng.NextNumber(-40, 40),
				size: (row === "ShardsRow" ? 32 : 57) + 10 * math.sin(angle),
				departure: scatterDuration + i * stagger,
			});
		}

		const firstHit = scatterDuration + flightDuration;
		const lastHit = firstHit + (total - 1) * stagger;
		let elapsed = 0;
		scope.add(onFrame(dt => {
			elapsed += dt;
			if (elapsed >= lastHit + sparkleDuration || !icon.Parent || !isTargetVisible(icon, gui)) {
				scope.dispose();
				return;
			}

			const target = Effects.screenPosition(icon.AbsolutePosition.add(icon.AbsoluteSize.div(2)));
			const spread = math.min(elapsed / scatterDuration, 1);
			const reach = 1 - (1 - spread) ** 3;
			const bounce = 4 * spread * (1 - spread);
			for (const piece of pieces) {
				if (!piece.gem.Visible) continue;
				const flight = math.max(0, (elapsed - piece.departure) / flightDuration);
				if (flight >= 1) {
					piece.gem.Visible = false;
					continue;
				}

				const start = new UDim2(0.5, piece.offset.X * reach, 0.47, piece.offset.Y * reach - 95 * bounce);
				const pull = flight * flight;
				const arc = 4 * pull * (1 - pull);
				const bend = new Vector2(-110, -80).add(piece.offset.mul(0.45)).mul(arc);
				const size = piece.size * math.min(reach * 1.8, 1) * (1 + 0.21 * bounce - 0.52 * pull);
				piece.gem.Position = start.Lerp(target, pull).add(UDim2.fromOffset(bend.X, bend.Y));
				piece.gem.Size = UDim2.fromOffset(size, size);
				piece.gem.Rotation = piece.tilt * (reach - pull) + 18 * arc;
				piece.gem.ImageTransparency = math.clamp((pull - 0.82) / 0.18, 0, 1);
			}

			if (elapsed < firstHit) return;
			const fade = math.max(0, (elapsed - lastHit) / sparkleDuration);
			const pulse = math.sin(math.pi * (elapsed - firstHit) / (lastHit + sparkleDuration - firstHit));
			const size = 86 * pulse;
			sparkle.Position = target.add(UDim2.fromOffset(19, -20));
			sparkle.Size = UDim2.fromOffset(size, size);
			sparkle.Rotation = (elapsed - firstHit) * 210;
			sparkle.ImageTransparency = fade;
		}));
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

		const scope = track(overlay, 0.5);
		scope.tween(overlay, new TweenInfo(0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			BackgroundTransparency: 1,
		});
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

		const scope = track(frame, 2);
		scope.tween(scale, new TweenInfo(0.4, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
			Scale: 1,
		});
		scope.delay(1.6, () => {
			if (scale.Parent === undefined) return;
			scope.tween(scale, new TweenInfo(0.3, Enum.EasingStyle.Quad, Enum.EasingDirection.In), {
				Scale: 0,
			});
		});
	},
};
