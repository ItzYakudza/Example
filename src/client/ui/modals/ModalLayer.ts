import { cleanup, create, effect, source, spring } from "@rbxts/vide";
import { MODAL_STYLES, activeModal, defaultDuration, modalVersion, resolveModal } from "client/ui/modals/Modals";
import { Theme } from "client/ui/theme/Theme";

/** Белая карточка по центру экрана, как в Pet Simulator 99. */
const CARD_WIDTH = 560;
const PADDING = 28;
const BADGE_SIZE = 96;
const BUTTON_HEIGHT = 62;

const CARD_TEXT_DARK = Color3.fromRGB(42, 46, 66);
const CARD_TEXT_MUTED = Color3.fromRGB(108, 114, 138);
const CARD_SHADOW = Color3.fromRGB(8, 10, 24);

/** Акцент текущей модалки (или нейтральный серый, когда показывать нечего). */
const accent = () => {
	const entry = activeModal();
	return entry !== undefined ? MODAL_STYLES[entry.Request.Kind].Accent : Color3.fromRGB(200, 205, 225);
};

const buttonColor = () => {
	const entry = activeModal();
	return entry !== undefined ? MODAL_STYLES[entry.Request.Kind].Button : Color3.fromRGB(70, 140, 235);
};

const hasText = () => {
	const entry = activeModal();
	return entry !== undefined && entry.Request.Text !== undefined && entry.Request.Text !== "";
};

const isConfirm = () => activeModal()?.Request.Confirm !== undefined;

/** Кнопка карточки: белая обводка, градиент и подпись с обводкой — как у остального UI. */
function CardButton(props: {
	name: string;
	label: () => string;
	color: Color3 | (() => Color3);
	textColor: Color3;
	layoutOrder: () => number;
	size: () => UDim2;
	visible?: () => boolean;
	onClick: () => void;
}) {
	return create("TextButton")({
		Name: props.name,
		Size: () => props.size(),
		LayoutOrder: () => props.layoutOrder(),
		BackgroundColor3: props.color,
		Text: "",
		AutoButtonColor: false,
		Visible: props.visible,

		Activated: props.onClick,

		[0]: create("UICorner")({ CornerRadius: new UDim(0, 18) }),
		[1]: create("UIStroke")({
			Color: Color3.fromRGB(255, 255, 255),
			Thickness: 3,
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
		}),
		[2]: create("TextLabel")({
			Name: "Label",
			Size: UDim2.fromScale(1, 1),
			BackgroundTransparency: 1,
			Text: props.label,
			TextSize: 25,
			FontFace: Theme.fonts.display,
			TextColor3: props.textColor,

			[0]: create("UIStroke")({
				Color: Color3.fromRGB(40, 45, 65),
				Thickness: 3,
				LineJoinMode: Enum.LineJoinMode.Bevel,
			}),
		}),
	});
}

/**
 * Модальный слой: затемняет фон и показывает белую карточку поверх всех панелей,
 * не закрывая их. Панели под ним остаются на месте — до них просто не дотянуться,
 * пока игрок не ответит или пока плашка не уйдёт сама.
 */
export function ModalLayer() {
	const scaleTarget = source(0.86);
	const [scale] = spring(scaleTarget, 0.16, 0.7);
	const dimTarget = source(0);
	const [dim] = spring(dimTarget, 0.18, 0.75);

	let autoCloseThread: thread | undefined;
	const stopAutoClose = () => {
		if (autoCloseThread !== undefined) {
			task.cancel(autoCloseThread);
			autoCloseThread = undefined;
		}
	};

	effect(() => {
		modalVersion();
		const entry = activeModal();

		if (entry === undefined) {
			stopAutoClose();
			scaleTarget(0.86);
			dimTarget(0);
			return;
		}

		dimTarget(0.55);
		scaleTarget(1);

		const duration = entry.Request.Duration ?? defaultDuration(entry.Request.Kind);
		if (duration !== undefined) {
			stopAutoClose();
			autoCloseThread = task.delay(duration, () => resolveModal(true));
		}
	});

	cleanup(stopAutoClose);

	// Клик по фону закрывает только те плашки, где нет выбора (не подтверждения)
	const blocker = create("TextButton")({
		Name: "Blocker",
		Size: UDim2.fromScale(1, 1),
		BackgroundColor3: CARD_SHADOW,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Visible: () => activeModal() !== undefined,
		Active: true,
		ZIndex: 0,

		Activated: () => {
			if (activeModal() === undefined) return;
			if (isConfirm()) return;
			resolveModal(true);
		},
	});

	const dimFrame = create("Frame")({
		Name: "Dim",
		Size: UDim2.fromScale(1, 1),
		BackgroundColor3: CARD_SHADOW,
		BackgroundTransparency: () => 1 - dim() * 0.55,
		BorderSizePixel: 0,
		Visible: () => activeModal() !== undefined,
		ZIndex: 0,
	});

	const primary = CardButton({
		name: "Primary",
		label: () => activeModal()?.Request.Button ?? "OK",
		color: buttonColor,
		textColor: Color3.fromRGB(255, 255, 255),
		layoutOrder: () => (isConfirm() ? 2 : 1),
		size: () => (isConfirm() ? UDim2.fromScale(0.5, 1) : UDim2.fromScale(1, 1)),
		onClick: () => resolveModal(true),
	});

	const secondary = CardButton({
		name: "Secondary",
		label: () => activeModal()?.Request.Confirm ?? "",
		color: Color3.fromRGB(228, 232, 244),
		textColor: CARD_TEXT_DARK,
		layoutOrder: () => 1,
		size: () => UDim2.fromScale(0.5, 1),
		visible: isConfirm,
		onClick: () => resolveModal(false),
	});

	// Всё содержимое карточки — потоком: карточка сама подстраивает высоту
	const content = create("Frame")({
		Name: "Content",
		Size: new UDim2(1, -PADDING * 2, 0, 0),
		Position: UDim2.fromOffset(PADDING, 20),
		AutomaticSize: Enum.AutomaticSize.Y,
		BackgroundTransparency: 1,

		[0]: create("UIListLayout")({
			Padding: new UDim(0, 14),
			SortOrder: Enum.SortOrder.LayoutOrder,
			HorizontalAlignment: Enum.HorizontalAlignment.Center,
		}),
		[1]: create("UIPadding")({
			PaddingBottom: new UDim(0, PADDING),
		}),

		// Круг со значком
		[2]: create("Frame")({
			Name: "Badge",
			Size: UDim2.fromOffset(BADGE_SIZE, BADGE_SIZE),
			BackgroundColor3: accent,
			BorderSizePixel: 0,
			LayoutOrder: 1,

			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({
				Color: Color3.fromRGB(255, 255, 255),
				Thickness: 5,
			}),
			[2]: create("TextLabel")({
				Name: "Glyph",
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Text: () => {
					const entry = activeModal();
					if (entry === undefined) return "";
					return entry.Request.Glyph ?? MODAL_STYLES[entry.Request.Kind].Glyph;
				},
				TextSize: 52,
				FontFace: Theme.fonts.display,
				TextColor3: Color3.fromRGB(255, 255, 255),

				[0]: create("UIStroke")({
					Color: Color3.fromRGB(40, 45, 65),
					Thickness: 3,
					LineJoinMode: Enum.LineJoinMode.Bevel,
				}),
			}),
		}),

		[3]: create("TextLabel")({
			Name: "Title",
			Size: new UDim2(1, 0, 0, 44),
			AutomaticSize: Enum.AutomaticSize.Y,
			BackgroundTransparency: 1,
			Text: () => activeModal()?.Request.Title ?? "",
			TextSize: 33,
			FontFace: Theme.fonts.display,
			TextColor3: CARD_TEXT_DARK,
			TextWrapped: true,
			LayoutOrder: 2,
		}),

		[4]: create("TextLabel")({
			Name: "Text",
			Size: new UDim2(1, 0, 0, 0),
			AutomaticSize: Enum.AutomaticSize.Y,
			BackgroundTransparency: 1,
			Text: () => activeModal()?.Request.Text ?? "",
			TextSize: 21,
			FontFace: Theme.fonts.bold,
			TextColor3: CARD_TEXT_MUTED,
			TextWrapped: true,
			LayoutOrder: 3,
			Visible: hasText,
		}),

		[5]: create("Frame")({
			Name: "Buttons",
			Size: new UDim2(1, 0, 0, BUTTON_HEIGHT),
			BackgroundTransparency: 1,
			LayoutOrder: 4,

			[0]: create("UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				Padding: new UDim(0, 16),
				SortOrder: Enum.SortOrder.LayoutOrder,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Center,
			}),
			[1]: secondary,
			[2]: primary,
		}),
	});

	return create("Frame")({
		Name: "Modals",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		// Выше всех панелей, уведомлений и эффектов
		ZIndex: 100,

		[0]: blocker,
		[1]: dimFrame,

		[2]: create("Frame")({
			Name: "Card",
			Size: new UDim2(0, CARD_WIDTH, 0, 0),
			AutomaticSize: Enum.AutomaticSize.Y,
			Position: UDim2.fromScale(0.5, 0.5),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: Color3.fromRGB(255, 255, 255),
			BorderSizePixel: 0,
			Visible: () => activeModal() !== undefined,
			ZIndex: 2,

			[0]: create("UIScale")({ Scale: () => scale() }),
			[1]: create("UICorner")({ CornerRadius: new UDim(0, 28) }),
			[2]: create("UIStroke")({
				Color: accent,
				Thickness: 5,
			}),

			// Цветная полоса сверху
			[3]: create("Frame")({
				Name: "Header",
				Size: new UDim2(1, -48, 0, 12),
				Position: new UDim2(0.5, 0, 0, 16),
				AnchorPoint: new Vector2(0.5, 0),
				BackgroundColor3: accent,
				BorderSizePixel: 0,

				[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			}),

			[4]: content,
		}),
	});
}
