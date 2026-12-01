import { TweenService } from "@rbxts/services";
import { cleanup, create } from "@rbxts/vide";
import { Theme } from "client/ui/theme/Theme";

export interface NotificationData {
	Title: string;
	Text: string;
	/** Картинка слева (rbxassetid://...). */
	Icon?: string;
	/** Цвет акцентной полоски и заголовка. */
	Color?: Color3;
}

/** Сколько уведомлений видно одновременно: остальные ждут в очереди. */
const MAX_VISIBLE = 3;
/** Сколько секунд уведомление висит на экране. */
const LIFETIME = 3.5;
const TOAST_HEIGHT = 84;
const GAP = 10;

const queue: NotificationData[] = [];
let layer: Frame | undefined;
let visibleCount = 0;
let nextOrder = 0;

function createToast(data: NotificationData): Frame {
	const accent = data.Color ?? Color3.fromRGB(255, 215, 80);

	// Внешний Frame лежит в UIListLayout и держит место, внутренний Frame двигается и исчезает:
	// так анимация не борется с раскладкой.
	const toast = create("Frame")({
		Name: "Toast",
		Size: UDim2.fromOffset(380, TOAST_HEIGHT),
		BackgroundTransparency: 1,
		LayoutOrder: nextOrder,
	});

	const body = create("CanvasGroup")({
		Name: "Body",
		Size: UDim2.fromScale(1, 1),
		Position: UDim2.fromOffset(60, 0),
		BackgroundColor3: Color3.fromRGB(34, 38, 72),
		BorderSizePixel: 0,
		GroupTransparency: 1,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(12, 13, 30),
			Thickness: 4,
		}),
		[2]: create("UIGradient")({
			Color: new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(175, 175, 195)),
			Rotation: 90,
		}),

		// Цветная полоска слева
		[3]: create("Frame")({
			Size: new UDim2(0, 8, 1, 0),
			BackgroundColor3: accent,
			BorderSizePixel: 0,
		}),

		[4]: create("ImageLabel")({
			Size: UDim2.fromOffset(52, 52),
			Position: new UDim2(0, 22, 0.5, 0),
			AnchorPoint: new Vector2(0, 0.5),
			BackgroundTransparency: 1,
			Image: data.Icon ?? "",
			ScaleType: Enum.ScaleType.Fit,
			Visible: data.Icon !== undefined && data.Icon !== "",
		}),

		[5]: create("TextLabel")({
			Size: new UDim2(1, -92, 0, 28),
			Position: UDim2.fromOffset(84, 10),
			BackgroundTransparency: 1,
			Text: data.Title,
			TextSize: 22,
			FontFace: Theme.fonts.display,
			TextColor3: accent,
			TextXAlignment: Enum.TextXAlignment.Left,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(20, 20, 30),
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),

		[6]: create("TextLabel")({
			Size: new UDim2(1, -92, 0, 30),
			Position: UDim2.fromOffset(84, 40),
			BackgroundTransparency: 1,
			Text: data.Text,
			TextSize: 20,
			FontFace: Theme.fonts.bold,
			TextColor3: Color3.fromRGB(235, 238, 255),
			TextXAlignment: Enum.TextXAlignment.Left,
			TextTruncate: Enum.TextTruncate.AtEnd,
		}),
	});

	body.Parent = toast;
	return toast;
}

function show(data: NotificationData) {
	if (layer === undefined) return;

	visibleCount++;
	nextOrder++;
	const toast = createToast(data);
	toast.Parent = layer;

	const body = toast.FindFirstChild("Body") as CanvasGroup;
	const slideIn = new TweenInfo(0.35, Enum.EasingStyle.Back, Enum.EasingDirection.Out);
	TweenService.Create(body, slideIn, { Position: UDim2.fromOffset(0, 0), GroupTransparency: 0 }).Play();

	task.delay(LIFETIME, () => {
		// Уезжает вправо и тает
		const slideOut = new TweenInfo(0.25, Enum.EasingStyle.Quad, Enum.EasingDirection.In);
		const out = TweenService.Create(body, slideOut, { Position: UDim2.fromOffset(60, 0), GroupTransparency: 1 });
		out.Completed.Connect(() => {
			// Схлопываем место, чтобы остальные плавно подъехали, и только потом удаляем
			const collapse = TweenService.Create(toast, new TweenInfo(0.2, Enum.EasingStyle.Quad), {
				Size: UDim2.fromOffset(380, 0),
			});
			collapse.Completed.Connect(() => {
				toast.Destroy();
				visibleCount--;
				pump();
			});
			collapse.Play();
		});
		out.Play();
	});
}

/** Показывает уведомления из очереди, пока есть свободные места. */
function pump() {
	while (visibleCount < MAX_VISIBLE && queue.size() > 0) {
		const data = queue.shift();
		if (data !== undefined) show(data);
	}
}

/** Контейнер уведомлений: UIListLayout сам выстраивает их столбиком. Один на приложение. */
export function NotificationLayer() {
	const frame = create("Frame")({
		Name: "Notifications",
		Size: new UDim2(0, 380, 1, -64),
		Position: new UDim2(1, -32, 0, 32),
		AnchorPoint: new Vector2(1, 0),
		BackgroundTransparency: 1,
		ZIndex: 40,

		[0]: create("UIListLayout")({
			Padding: new UDim(0, GAP),
			SortOrder: Enum.SortOrder.LayoutOrder,
			VerticalAlignment: Enum.VerticalAlignment.Top,
			HorizontalAlignment: Enum.HorizontalAlignment.Right,
		}),
	});

	layer = frame;
	pump();

	cleanup(() => {
		if (layer === frame) layer = undefined;
		queue.clear();
		visibleCount = 0;
	});

	return frame;
}

export const Notifications = {
	/** Ставит уведомление в очередь: одновременно видно не больше MAX_VISIBLE, остальные ждут. */
	push(data: NotificationData) {
		queue.push(data);
		pump();
	},
};
