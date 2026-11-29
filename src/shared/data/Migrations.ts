// shared/data/Migrations.ts
import { DATA_VERSION, PlayerData } from "./PlayerData";

/**
 * Миграции схемы: migrations[n] переводит данные версии n в версию n + 1.
 * Пример: [2]: (data) => { data.Coins = 0; } переводит версию 2 в 3.
 */
const migrations: Record<number, (data: PlayerData) => void> = {
	// 1 -> 2: гемы, реберты и дата первого входа. Реальную дату первого входа старых профилей мы не знаем,
	// поэтому берём момент миграции.
	[1]: (data) => {
		data.Gems = 0;
		data.Rebirths = 0;
		data.FirstJoin = os.time();
	},
};

function isEmpty(value: object): boolean {
	for (const [_key] of pairs(value)) {
		return false;
	}
	return true;
}

/**
 * Приводит данные профиля к актуальной схеме. Вызывать ДО profile.Reconcile():
 * иначе Reconcile выставит Version из шаблона и старые профили пропустят миграции.
 */
export function migrateData(data: PlayerData): void {
	const record = data as unknown as Record<string, unknown>;

	if (!typeIs(record.Version, "number")) {
		// Новый профиль: Reconcile сам выставит актуальную Version
		if (isEmpty(data)) return;
		// Профили, сохранённые до появления Version, это версия 1
		record.Version = 1;
	}

	let version = data.Version;
	// Профиль новее кода (откат версии): не трогаем и не понижаем Version
	if (version > DATA_VERSION) return;
	while (version < DATA_VERSION) {
		const step = migrations[version];
		assert(step !== undefined, `[Migrations] No migration from v${version} to v${version + 1}`);
		step(data);
		version += 1;
	}

	data.Version = DATA_VERSION;
}
