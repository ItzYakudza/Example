import { DATA_VERSION, type PlayerData } from "./PlayerData";

// Arena starts at v1 in its own store. Key N transforms version N into N + 1.
const migrations: Record<number, (data: PlayerData) => void> = {
};

export function migrateData(data: PlayerData): void {
	// ProfileStore can supply an empty record before Reconcile on first join.
	if (next(data)[0] === undefined) return;
	let version = data.Version;
	assert(typeIs(version, "number") && version >= 1 && version <= DATA_VERSION && version % 1 === 0,
		"[Arena] Unsupported profile version");
	while (version < DATA_VERSION) {
		const migrate = migrations[version];
		assert(migrate, "[Arena] Missing migration from version " + version);
		migrate(data);
		version++;
		data.Version = version;
	}
}
