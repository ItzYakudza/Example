import { source } from "@rbxts/vide";

/**
 * Вид модальной плашки. Определяет значок, акцент и то, ждёт ли она нажатия.
 */
export type ModalKind = "success" | "info" | "confirm" | "warning" | "error" | "reward";

export interface ModalRequest {
	Kind: ModalKind;
	Title: string;
	/** Основной текст. Может быть пустым, если хватает заголовка. */
	Text?: string;
	/** Эмодзи/глиф вместо стандартного значка вида. */
	Glyph?: string;
	/** Текст основной кнопки. По умолчанию «OK». */
	Button?: string;
	/**
	 * Если задано — это подтверждение: две кнопки, OnResult придёт
	 * true при согласии и false при отказе. Без Confirm — одна кнопка, OnResult(true).
	 */
	Confirm?: string;
	/** Автозакрытие в секундах. По умолчанию 3 для success/info/reward, иначе ждёт нажатия. */
	Duration?: number;
	/** Результат: true — основная кнопка, false — отказ/закрытие. */
	OnResult?: (accepted: boolean) => void;
}

export interface ModalEntry {
	Id: number;
	Request: ModalRequest;
}

/**
 * Очередь модальных плашек. Показываем по одной: плашка перекрывает экран,
 * стопка из них читалась бы плохо. Остальные ждут, пока закроют текущую.
 */
const queue: ModalEntry[] = [];
let nextId = 1;

/** Текущая показываемая модалка для слоя. undefined — показывать нечего. */
export const activeModal = source<ModalEntry | undefined>(undefined);
/** Растёт на каждый показ и закрытие: слой перезапускает анимации. */
export const modalVersion = source(0);

function pump() {
	if (activeModal() !== undefined) return;
	const entry = queue.shift();
	if (entry === undefined) return;
	activeModal(entry);
	modalVersion(modalVersion() + 1);
}

/**
 * Закрыть текущую модалку и перейти к следующей.
 * accepted = true, если игрок нажал основную кнопку.
 */
export function resolveModal(accepted: boolean) {
	const current = activeModal();
	if (current === undefined) return;

	activeModal(undefined);
	modalVersion(modalVersion() + 1);
	current.Request.OnResult?.(accepted);

	// Кадр на анимацию ухода, потом следующая из очереди
	task.defer(pump);
}

/** Показать плашку. Возвращает id, чтобы при необходимости снять её из очереди. */
export function pushModal(request: ModalRequest): number {
	const entry: ModalEntry = { Id: nextId, Request: request };
	nextId++;
	queue.push(entry);
	pump();
	return entry.Id;
}

/** Убрать из очереди ещё не показанную плашку (текущую не трогает). */
export function cancelModal(id: number) {
	for (let i = 1; i < queue.size(); i++) {
		if (queue[i].Id === id) {
			queue.remove(i);
			return;
		}
	}
}

export interface ModalStyle {
	/** Значок, если в запросе не задан свой. */
	Glyph: string;
	Accent: Color3;
	Button: Color3;
}

/** Значки и цвета по виду плашки. */
export const MODAL_STYLES: Record<ModalKind, ModalStyle> = {
	success: { Glyph: "✓", Accent: Color3.fromRGB(58, 176, 92), Button: Color3.fromRGB(70, 200, 100) },
	info: { Glyph: "i", Accent: Color3.fromRGB(58, 120, 214), Button: Color3.fromRGB(70, 140, 235) },
	confirm: { Glyph: "?", Accent: Color3.fromRGB(58, 120, 214), Button: Color3.fromRGB(70, 140, 235) },
	warning: { Glyph: "!", Accent: Color3.fromRGB(228, 154, 32), Button: Color3.fromRGB(245, 175, 50) },
	error: { Glyph: "✕", Accent: Color3.fromRGB(206, 62, 62), Button: Color3.fromRGB(225, 75, 75) },
	reward: { Glyph: "★", Accent: Color3.fromRGB(160, 110, 220), Button: Color3.fromRGB(175, 120, 235) },
};

/** Сколько плашка висит сама, если Duration не задан. undefined — ждёт нажатия. */
export function defaultDuration(kind: ModalKind): number | undefined {
	if (kind === "success" || kind === "info" || kind === "reward") return 3;
	return undefined;
}

// ---------- Удобные обёртки ----------

/** Операция удалась, что-то получено. */
export function showSuccess(title: string, text?: string) {
	pushModal({ Kind: "success", Title: title, Text: text });
}

/** Нейтральное сообщение. */
export function showInfo(title: string, text?: string) {
	pushModal({ Kind: "info", Title: title, Text: text });
}

/** Ошибка: сервер отказал или что-то сломалось. */
export function showError(title: string, text?: string) {
	pushModal({ Kind: "error", Title: title, Text: text });
}

/** Нехватка чего-либо: гемов, кликов, уровня. */
export function showNotEnough(title: string, text?: string) {
	pushModal({ Kind: "warning", Title: title, Text: text });
}

/** Подтверждение действия двумя кнопками. */
export function showConfirm(title: string, text: string, onResult: (accepted: boolean) => void, acceptLabel = "YES") {
	pushModal({ Kind: "confirm", Title: title, Text: text, Confirm: acceptLabel, Button: "NO", OnResult: onResult });
}

/** Награда: гемы, клики, приз. */
export function showReward(title: string, text?: string, glyph?: string) {
	pushModal({ Kind: "reward", Title: title, Text: text, Glyph: glyph });
}
