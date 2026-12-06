// shared/DI.ts
// Service locator для динамического доступа к модулям, зарегистрированным Bootstrap.
// Обычные compile-time зависимости предпочтительно импортировать напрямую.

type Factory<T> = () => T;

const instances = new Map<string, unknown>();
const factories = new Map<string, Factory<unknown>>();

export const DI = {
	/** Зарегистрировать фабрику (вызывается один раз при resolve). */
	register<T>(token: string, factory: Factory<T>) {
		assert(!factories.has(token), `[DI] Already registered: ${token}`);
		factories.set(token, factory as Factory<unknown>);
	},

	/** Зарегистрировать уже созданный инстанс (синглтон модуля). */
	bind<T>(token: string, instance: T) {
		instances.set(token, instance);
	},

	/** Получить сервис. Если есть factory и нет instance — создаст. */
	get<T>(token: string): T {
		const existing = instances.get(token);
		if (existing !== undefined) {
			return existing as T;
		}

		const factory = factories.get(token);
		assert(factory !== undefined, `[DI] Not registered: ${token}`);

		const created = factory();
		instances.set(token, created);
		return created as T;
	},

	tryGet<T>(token: string): T | undefined {
		const existing = instances.get(token);
		if (existing !== undefined) return existing as T;

		const factory = factories.get(token);
		if (!factory) return undefined;

		const created = factory();
		instances.set(token, created);
		return created as T;
	},

	has(token: string): boolean {
		return instances.has(token) || factories.has(token);
	},

	/** Сброс (для тестов / перезагрузки). */
	clear() {
		instances.clear();
		factories.clear();
	},
};
