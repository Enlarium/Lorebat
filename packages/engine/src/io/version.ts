// Format versions: docs/format/versioning.md.
import type { Version } from "@lorebat/protocol";

/** The version this engine reads and writes. */
export const CURRENT_VERSION: Readonly<Version> = Object.freeze({ major: 0, minor: 0, patch: 10 });

/**
 * Versions this engine can read. Before 1.0.0 the shape changes without migrations, so only
 * versions the current one reads unchanged are listed; from 1.0.0 every older version is, through
 * migrations. 0.0.10 adds live values in article bodies and the wiki's display calendar, so every
 * 0.0.9 file is a 0.0.10 file.
 */
const READABLE: readonly Version[] = [{ major: 0, minor: 0, patch: 9 }, CURRENT_VERSION];

export function compareVersions(a: Version, b: Version): number {
	return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

export function formatVersion(v: Version): string {
	return `${v.major}.${v.minor}.${v.patch}`;
}

export type VersionCheck = { ok: true } | { ok: false; message: string };

export function checkVersion(v: Version): VersionCheck {
	if (READABLE.some((r) => compareVersions(r, v) === 0)) return { ok: true };
	if (compareVersions(v, CURRENT_VERSION) > 0) {
		return { ok: false, message: `is at version ${formatVersion(v)}, newer than ${formatVersion(CURRENT_VERSION)}, the newest this version of Lorebat reads` };
	}
	return { ok: false, message: `is at pre-release version ${formatVersion(v)}, which has no migration to ${formatVersion(CURRENT_VERSION)}` };
}
