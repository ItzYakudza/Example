// shared/config/RebirthOptions.ts
// Вынесено отдельно, чтобы Upgrades (слоты кнопок) и Economy не импортировали друг друга по кругу.

/** Кнопки пакетного реберта: сколько ребертов можно сделать за раз. Открываются по порядку апгрейдом Rebirth Buttons. */
export const REBIRTH_OPTIONS: readonly number[] = [1, 2, 3, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];

/** Сколько кнопок открыто без апгрейда. */
export const BASE_REBIRTH_SLOTS = 3;

export function isRebirthOption(count: number): boolean {
	for (const option of REBIRTH_OPTIONS) {
		if (option === count) return true;
	}
	return false;
}

/** Номер кнопки в списке (0 = первая) или -1, если такой кнопки нет. */
export function rebirthOptionIndex(count: number): number {
	for (let i = 0; i < REBIRTH_OPTIONS.size(); i++) {
		if (REBIRTH_OPTIONS[i] === count) return i;
	}
	return -1;
}
