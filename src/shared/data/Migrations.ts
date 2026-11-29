
import { RunService } from "@rbxts/services";
import { DATA_VERSION, PlayerData } from "./PlayerData";

/**
 * Миграции схемы: migrations[n] переводит данные версии n в версию n + 1.
 */
const migrations: Record<number, (data: PlayerData) => void> = {
};

/**
 * Тестовые миграции Studio.
 * Не участвуют в DATA_VERSION и не запускаются на Production.
 */
const studioTestMigrations: Record<number, (data: PlayerData) => void> = {
    [0]: (data) => {
    },
};

function isEmpty(value: object): boolean {
    for (const [_key] of pairs(value)) {
        return false;
    }

    return true;
}

/**
 * Приводит данные профиля к актуальной схеме.
 * Вызывать ДО profile.Reconcile().
 */
export function migrateData(data: PlayerData): void {
    const record = data as unknown as Record<string, unknown>;
    const isNewProfile = !typeIs(record.Version, "number") && isEmpty(data);

    // Тестовая миграция [0] выполняется при каждом входе в Studio.
    if (RunService.IsStudio()) {
        studioTestMigrations[0](data);
    }

    if (isNewProfile) return;

    if (!typeIs(record.Version, "number")) {
        record.Version = 1;
    }

    let version = data.Version;

    // Профиль новее кода — не трогаем.
    if (version > DATA_VERSION) return;

    while (version < DATA_VERSION) {
        const step = migrations[version];

        assert(
            step !== undefined,
            `[Migrations] No migration from v${version} to v${version + 1}`,
        );

        step(data);
        version += 1;
    }

    data.Version = DATA_VERSION;
}
