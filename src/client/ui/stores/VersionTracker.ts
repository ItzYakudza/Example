import { source, Source } from "@rbxts/vide";

/** Tracks reactive versions for keyed state plus one broad subscription. */
export function createVersionTracker() {
	const versions = new Map<string, Source<number>>();
	const anyVersion = source(0);

	function versionOf(key: string): Source<number> {
		let version = versions.get(key);
		if (version === undefined) {
			version = source(0);
			versions.set(key, version);
		}
		return version;
	}

	return {
		read(key: string) {
			versionOf(key)();
		},

		bump(key: string) {
			const version = versionOf(key);
			version(version() + 1);
		},

		readAny() {
			anyVersion();
		},

		bumpAny() {
			anyVersion(anyVersion() + 1);
		},

		bumpAll() {
			for (const [, version] of versions) {
				version(version() + 1);
			}
		},
	};
}
