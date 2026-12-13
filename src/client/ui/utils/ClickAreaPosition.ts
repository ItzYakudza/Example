import { source } from "@rbxts/vide";

/**
 * Смещение зоны клика от её базовой позиции, в дизайн-пикселях (1920×1080).
 * Одна точка правды для кнопки клика и «+N» / «CRIT!»: утащил кнопку — числа летят за ней.
 */
export const clickAreaShift = source(new Vector2(0, 0));

/** Базовая позиция зоны клика. */
export const CLICK_AREA_BASE = new UDim2(0.5, 0, 1, -48);

/** Базовая ширина зоны клика в дизайн-пикселях — по ней считаем масштаб интерфейса. */
export const CLICK_AREA_WIDTH = 220;
export const CLICK_BUTTON_HEIGHT = 214;
export const CLICK_BUTTON_LOWER_HALF_CENTER_OFFSET = -CLICK_BUTTON_HEIGHT / 4;

/** Куда можно утащить кнопку, чтобы она не улетела под HUD или за край экрана. */
const MIN_SHIFT_X = -200;
const MAX_SHIFT_X = 300;
const MIN_SHIFT_Y = -140;
const MAX_SHIFT_Y = 0;

let dragStart: { readonly x: number; readonly y: number; readonly shift: Vector2 } | undefined;

/** Точка, с которой начали тянуть: по ней отличаем клик от перетаскивания. */
export function clickAreaStart(): Vector2 | undefined {
	return dragStart === undefined ? undefined : new Vector2(dragStart.x, dragStart.y);
}

/** Запомнить точку, с которой начали тянуть. */
export function beginClickAreaDrag(input: InputObject) {
	dragStart = { x: input.Position.X, y: input.Position.Y, shift: clickAreaShift() };
}

/**
 * Сдвинуть зону клика вслед за курсором.
 * `uiScale` — во сколько раз интерфейс растянут относительно дизайна: делим на него,
 * чтобы кнопка шла ровно под курсором на любом разрешении.
 */
export function updateClickAreaDrag(input: InputObject, uiScale: number) {
	if (dragStart === undefined) return;

	const scale = math.max(uiScale, 0.01);
	const dx = (input.Position.X - dragStart.x) / scale;
	const dy = (input.Position.Y - dragStart.y) / scale;

	clickAreaShift(
		new Vector2(
			math.clamp(dragStart.shift.X + dx, MIN_SHIFT_X, MAX_SHIFT_X),
			math.clamp(dragStart.shift.Y + dy, MIN_SHIFT_Y, MAX_SHIFT_Y),
		),
	);
}

export function endClickAreaDrag() {
	dragStart = undefined;
}

/** Итоговая позиция зоны клика: база + перетаскивание. */
export function clickAreaPosition(): UDim2 {
	const shift = clickAreaShift();
	return new UDim2(
		CLICK_AREA_BASE.X.Scale,
		CLICK_AREA_BASE.X.Offset + shift.X,
		CLICK_AREA_BASE.Y.Scale,
		CLICK_AREA_BASE.Y.Offset + shift.Y,
	);
}
