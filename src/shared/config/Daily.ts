// shared/config/Daily.ts
// Ежедневные награды: 7 дней по кругу, стрик растёт, если заходить не реже раза в 2 суток.

export interface DailyReward {
	/** Гемы. */
	Gems?: number;
	/** Клики: столько кликов текущей силы (с ребертами и апгрейдами). */
	ClickBurst?: number;
}

/** Награды по дням цикла (индекс 0 = первый день). Седьмой день: джекпот. */
export const DAILY_REWARDS: readonly DailyReward[] = [
	{ Gems: 10 },
	{ ClickBurst: 400 },
	{ Gems: 20 },
	{ ClickBurst: 1500 },
	{ Gems: 40 },
	{ ClickBurst: 5000 },
	{ Gems: 100, ClickBurst: 15000 },
];

/** Награду можно забирать раз в столько секунд (20 часов: можно чуть раньше вчерашнего времени). */
export const DAILY_COOLDOWN = 20 * 60 * 60;
/** Если с прошлого сбора прошло больше секунд, стрик сгорает (48 часов). */
export const DAILY_STREAK_WINDOW = 48 * 60 * 60;
/** Бонус за каждую пройденную неделю стрика: +25% к награде, максимум +200%. */
export const DAILY_WEEK_BONUS = 0.25;
export const DAILY_BONUS_CAP = 2;

export interface DailyState {
	/** Текущий стрик с учётом сгоревшего (0, если пропущено больше DAILY_STREAK_WINDOW). */
	Streak: number;
	/** День цикла, который забирается следующим (0..6). */
	Day: number;
	/** Можно ли забрать награду прямо сейчас. */
	Claimable: boolean;
	/** Через сколько секунд можно будет забрать (0, если уже можно). */
	WaitSeconds: number;
	/** Множитель награды от пройденных недель: 1.00, 1.25, … */
	Bonus: number;
}

/** Состояние ежедневной награды. Одна и та же функция на сервере и клиенте. */
export function dailyState(streak: number, lastClaim: number, now: number): DailyState {
	const elapsed = now - lastClaim;
	const alive = lastClaim > 0 && elapsed <= DAILY_STREAK_WINDOW ? streak : 0;
	const wait = lastClaim > 0 ? math.max(0, DAILY_COOLDOWN - elapsed) : 0;
	const weeks = math.floor(alive / DAILY_REWARDS.size());
	return {
		Streak: alive,
		Day: alive % DAILY_REWARDS.size(),
		Claimable: wait <= 0,
		WaitSeconds: wait,
		Bonus: 1 + math.min(weeks * DAILY_WEEK_BONUS, DAILY_BONUS_CAP),
	};
}
