import { cleanup, create, effect, source, spring } from "@rbxts/vide";
import { RunService } from "@rbxts/services";
import { Theme } from "client/ui/theme/Theme";

// Один общий блик на все полоски: Heartbeat работает, только пока есть хотя бы одна видимая полоска.
const shine = source(-0.4);
let watchers = 0;
let heartbeat: RBXScriptConnection | undefined;
let phase = 0;

function acquireShine() {
	watchers++;
	if (heartbeat !== undefined) return;
	heartbeat = RunService.Heartbeat.Connect((dt) => {
		phase = (phase + dt / 2.2) % 1.6; // период ~2.2 c, пауза между проходами
		shine(-0.4 + phase * 1.6);
	});
}

function releaseShine() {
	watchers--;
	if (watchers <= 0 && heartbeat !== undefined) {
		heartbeat.Disconnect();
		heartbeat = undefined;
		watchers = 0;
	}
}

export interface ProgressBarProps {
	/** Заполнение 0..1. Меняется плавно (пружина). */
	fraction: () => number;
	/** Цвет заливки: верх и низ градиента. */
	top: () => Color3;
	bottom: () => Color3;
	/** Текст поверх полоски (необязательно). */
	text?: () => string;
	textSize?: number;
	size: UDim2;
	position?: UDim2;
	anchorPoint?: Vector2;
	/** Блик бежит, только пока true (обычно: окно открыто). По умолчанию выключен. */
	active?: () => boolean;
	layoutOrder?: number;
}

/** Красивая полоска прогресса: тёмный жёлоб с обводкой, глянцевая заливка с пружиной, блик, подпись. */
export function ProgressBar(props: ProgressBarProps) {
	const [smooth] = spring(() => math.clamp(props.fraction(), 0, 1), 0.18, 0.9);

	if (props.active !== undefined) {
		const active = props.active;
		effect(() => {
			if (active()) {
				acquireShine();
				cleanup(releaseShine);
			}
		});
	}

	// Заливка минимум чуть шире скругления, иначе при 0 торчит артефакт; при 0 прячем совсем
	const fillSize = () => UDim2.fromScale(math.clamp(smooth(), 0, 1), 1);
	const hasFill = () => smooth() > 0.004;

	return create("Frame")({
		Name: "ProgressBar",
		Size: props.size,
		Position: props.position,
		AnchorPoint: props.anchorPoint,
		LayoutOrder: props.layoutOrder,
		BackgroundColor3: Color3.fromRGB(14, 15, 32),
		BorderSizePixel: 0,
		ClipsDescendants: true,

		[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(8, 9, 20),
			Thickness: Theme.sizes.textStroke,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		// Лёгкая внутренняя тень жёлоба
		[2]: create("UIGradient")({
			Color: new ColorSequence(Color3.fromRGB(150, 150, 165), Color3.fromRGB(255, 255, 255)),
			Rotation: 90,
		}),

		[3]: create("Frame")({
			Name: "Fill",
			Size: fillSize,
			Visible: hasFill,
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BorderSizePixel: 0,
			ClipsDescendants: true,

			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			// Цвет заливки: вертикальный градиент, меняется вместе с состоянием
			[1]: create("UIGradient")({
				Color: () => new ColorSequence(props.top(), props.bottom()),
				Rotation: 90,
			}),
			// Глянец на верхней половине
			[2]: create("Frame")({
				Name: "Gloss",
				Size: new UDim2(1, -10, 0.38, 0),
				Position: new UDim2(0.5, 0, 0, 3),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BackgroundTransparency: 0.62,
				BorderSizePixel: 0,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),
			// Бегущий блик
			[3]: create("Frame")({
				Name: "Shine",
				Size: new UDim2(0.28, 0, 1, 0),
				Position: () => UDim2.fromScale(shine(), 0),
				BackgroundColor3: Color3.fromRGB(255, 255, 255),
				BackgroundTransparency: 0.55,
				BorderSizePixel: 0,
				Rotation: 0,

				[0]: create("UIGradient")({
					Transparency: new NumberSequence([
						new NumberSequenceKeypoint(0, 1),
						new NumberSequenceKeypoint(0.5, 0),
						new NumberSequenceKeypoint(1, 1),
					]),
				}),
			}),
		}),

		[4]: create("TextLabel")({
			Name: "Label",
			Size: UDim2.fromScale(1, 1),
				Position: UDim2.fromScale(0.5, 0.5),
				AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundTransparency: 1,
			Text: props.text ?? "",
			TextSize: props.textSize ?? 20,
			FontFace: Theme.fonts.display,
			TextColor3: Color3.fromRGB(255, 255, 255),
			ZIndex: 3,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(20, 20, 30),
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	});
}
