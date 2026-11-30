// shared/config/Spin.ts
// Lucky Spin: рулетка-лента с призами. Приз выбирает сервер, клиент только проигрывает анимацию.

export type Rarity = "Common" | "Rare" | "Epic" | "Legendary";

export interface SpinPrize {
	/** Подпись приза в ленте и в сообщении о выигрыше. */
	Label: string;
	/** Вес в розыгрыше: шанс = Weight / сумма всех весов. */
	Weight: number;
	Rarity: Rarity;
	/** Награда в гемах. */
	Gems?: number;
	/** Награда кликами: столько кликов твоей текущей силы (с ребертами и апгрейдами). */
	ClickBurst?: number;
}

/** Цена платного спина в гемах. */
export const SPIN_COST = 15;
/** Раз в сколько секунд доступен бесплатный спин. */
export const SPIN_FREE_COOLDOWN = 2 * 60 * 60;
/** Сколько секунд крутится лента. Сервер выдаёт приз после этого времени, чтобы не спойлерить результат. */
export const SPIN_DURATION = 5;

export const SPIN_PRIZES: readonly SpinPrize[] = [
	{ Label: "3 Gems", Weight: 30, Rarity: "Common", Gems: 3 },
	{ Label: "5 Gems", Weight: 25, Rarity: "Common", Gems: 5 },
	{ Label: "300 Clicks", Weight: 20, Rarity: "Common", ClickBurst: 300 },
	{ Label: "12 Gems", Weight: 15, Rarity: "Rare", Gems: 12 },
	{ Label: "1500 Clicks", Weight: 10, Rarity: "Rare", ClickBurst: 1500 },
	{ Label: "30 Gems", Weight: 6, Rarity: "Epic", Gems: 30 },
	{ Label: "10K Clicks", Weight: 4, Rarity: "Epic", ClickBurst: 10000 },
	{ Label: "150 Gems", Weight: 1, Rarity: "Legendary", Gems: 150 },
];

/** Выбор приза по числу roll из [0, 1): возвращает индекс в SPIN_PRIZES. */
export function rollPrize(roll: number): number {
	let total = 0;
	for (const prize of SPIN_PRIZES) total += prize.Weight;

	let target = roll * total;
	for (let i = 0; i < SPIN_PRIZES.size(); i++) {
		target -= SPIN_PRIZES[i].Weight;
		if (target < 0) return i;
	}
	return SPIN_PRIZES.size() - 1;
}
