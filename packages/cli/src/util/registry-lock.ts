/**
 * Per-project lock for `lunora add` items, persisted at
 * `lunora/.lunora-registry.json`.
 *
 * Per item it records two things:
 *
 * - `files`: the SHA-256 of each destination **as `add` last wrote it**. That
 * hash is the "base" in the 3-way reconcile on re-run, and the proof `remove`
 * needs that it is deleting what `add` put there.
 * - `manifest`: what the item declared — every destination (including ones `add`
 * skipped, which have no hash), the items it requires, and the names of the
 * resources it asks for in shared files. Names only, never values: the lock is
 * committed. An item without it was recorded by an older CLI, and `remove`
 * refuses until it is re-added, because it cannot tell what else that item
 * uses or depends on.
 *
 * The file is untrusted input: it arrives with the repository and `remove`
 * deletes what it names. So a lock that does not parse, or names a path outside
 * `lunora/`, is an error — never treated as empty, which would read as "nothing
 * else uses these files".
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync } from "node:fs";

import { LunoraError } from "@lunora/errors";
import { join } from "@visulima/path";

import { isInstallDestination, VALID_ITEM_NAME } from "../commands/registry/manifest";
import { assertNoSymlinkInside, writeFileInside } from "./no-follow-write";

/** Current on-disk lock format version. */
const LOCK_VERSION = 2 as const;

/** The lock file's name, relative to the project's `lunora/` directory. */
const LOCK_FILE = ".lunora-registry.json";

/** A `wrangler.jsonc` addition by name: the key path, and the entry or key names under it. */
interface LockBinding {
    names: string[];
    path: string[];
}

/** What an item declared when it was last added. */
interface LockManifest {
    bindings: LockBinding[];
    deps: string[];
    entrypointReexports: string[];
    envVars: string[];
    /** Every destination the item declares, whether or not `add` wrote it. */
    files: string[];
    pnpmDeniedBuilds: string[];
    requires: string[];
}

/** One item's recorded state. */
interface LockItem {
    /** Destination path (relative to the project root) → last-written content hash. */
    files: Record<string, string>;
    manifest?: LockManifest;
}

interface RegistryLock {
    items: Record<string, LockItem>;
    version: typeof LOCK_VERSION;
}

/** Absolute path to the lock file for a project root. */
const lockPath = (projectRoot: string): string => join(projectRoot, "lunora", LOCK_FILE);

/** SHA-256 (hex) of a file's text content — the unit of comparison for the 3-way reconcile. */
const hashContent = (content: string): string => createHash("sha256").update(content).digest("hex");

const invalid = (reason: string): never => {
    throw new LunoraError("BAD_REQUEST", `lunora/${LOCK_FILE} ${reason}. Fix it, or restore it from version control.`);
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const stringList = (value: unknown, field: string): string[] =>
    Array.isArray(value) && value.every((entry) => typeof entry === "string") ? value : invalid(`has a "${field}" that is not a list of strings`);

const destination = (path: string): string => (isInstallDestination(path) ? path : invalid(`names "${path}", which is not a file under lunora/`));

const itemName = (name: string): string => (VALID_ITEM_NAME.test(name) ? name : invalid(`names an invalid item "${name}"`));

const parseBinding = (value: unknown): LockBinding =>
    isRecord(value)
        ? { names: stringList(value.names, "bindings[].names"), path: stringList(value.path, "bindings[].path") }
        : invalid("has a binding that is not an object");

const parseLockManifest = (value: unknown): LockManifest => {
    if (!isRecord(value) || !Array.isArray(value.bindings)) {
        return invalid("has a malformed item record");
    }

    return {
        bindings: value.bindings.map((binding) => parseBinding(binding)),
        deps: stringList(value.deps, "deps"),
        entrypointReexports: stringList(value.entrypointReexports, "entrypointReexports"),
        envVars: stringList(value.envVars, "envVars"),
        files: stringList(value.files, "files").map((path) => destination(path)),
        pnpmDeniedBuilds: stringList(value.pnpmDeniedBuilds, "pnpmDeniedBuilds"),
        requires: stringList(value.requires, "requires").map((name) => itemName(name)),
    };
};

const parseItem = (value: unknown): LockItem => {
    if (!isRecord(value) || !isRecord(value.files)) {
        return invalid("has an item without a files map");
    }

    const manifest = value.manifest === undefined ? undefined : parseLockManifest(value.manifest);
    // An older CLI let an item write outside lunora/, and recorded it. Nothing may
    // act on such a path, and failing on it would strand the project, so a record
    // that old loses it.
    const entries = Object.entries(value.files).filter(([path]) => manifest !== undefined || isInstallDestination(path));
    const files = Object.fromEntries(
        entries.map(([path, hash]) => [destination(path), typeof hash === "string" ? hash : invalid(`has no hash for "${path}"`)]),
    );

    return manifest === undefined ? { files } : { files, manifest };
};

/** Read and validate the lock; an absent file is an empty lock. */
const readLock = (projectRoot: string): RegistryLock => {
    const path = lockPath(projectRoot);

    if (!existsSync(path)) {
        return { items: {}, version: LOCK_VERSION };
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(readFileSync(path, "utf8"));
    } catch {
        return invalid("is not valid JSON");
    }

    if (!isRecord(parsed) || !isRecord(parsed.items)) {
        return invalid('has no "items" object');
    }

    if (typeof parsed.version === "number" && parsed.version > LOCK_VERSION) {
        return invalid(`is version ${String(parsed.version)}, written by a newer CLI`);
    }

    return {
        items: Object.fromEntries(Object.entries(parsed.items).map(([name, item]) => [itemName(name), parseItem(item)])),
        version: LOCK_VERSION,
    };
};

/** Throw if the lock cannot be written without following a symlink; called before a run changes any file. */
const assertLockWritable = (projectRoot: string): void => {
    assertNoSymlinkInside(projectRoot, lockPath(projectRoot));
};

/** Persist the lock (pretty-printed, trailing newline); a lock with no items is deleted. */
const writeLock = (projectRoot: string, lock: RegistryLock): void => {
    if (Object.keys(lock.items).length === 0) {
        rmSync(lockPath(projectRoot), { force: true });

        return;
    }

    // Creates lunora/ too: an item can fail before its first file does, and the
    // missing directory would otherwise replace that error.
    writeFileInside(projectRoot, lockPath(projectRoot), `${JSON.stringify(lock, undefined, 2)}\n`);
};

/** The item recorded under `itemKey`. `Object.hasOwn`, because `constructor` is a valid item name. */
const lockItem = (lock: RegistryLock, itemKey: string): LockItem | undefined => (Object.hasOwn(lock.items, itemKey) ? lock.items[itemKey] : undefined);

const ensureItem = (lock: RegistryLock, itemKey: string): LockItem => {
    const item = lockItem(lock, itemKey) ?? { files: {} };

    // eslint-disable-next-line no-param-reassign -- `lock` is the accumulator these helpers exist to populate
    lock.items[itemKey] = item;

    return item;
};

/** Record (or overwrite) the last-written hash for one item's destination file. */
const recordFile = (lock: RegistryLock, itemKey: string, destinationRelative: string, content: string): void => {
    ensureItem(lock, itemKey).files[destinationRelative] = hashContent(content);
};

const union = (previous: ReadonlyArray<string>, next: ReadonlyArray<string>): string[] => [...new Set([...previous, ...next])];

/**
 * Record what an item declares. Files and resources accumulate across re-adds: a
 * newer item that dropped one does not take it back out of the project.
 * `requires` is the current version's.
 */
const recordManifest = (lock: RegistryLock, itemKey: string, next: LockManifest): void => {
    const item = ensureItem(lock, itemKey);
    const previous = item.manifest;

    if (previous === undefined) {
        item.manifest = next;

        return;
    }

    const bindings = new Map([...previous.bindings, ...next.bindings].map((binding) => [JSON.stringify([binding.path, binding.names]), binding]));

    item.manifest = {
        bindings: [...bindings.values()],
        deps: union(previous.deps, next.deps),
        entrypointReexports: union(previous.entrypointReexports, next.entrypointReexports),
        envVars: union(previous.envVars, next.envVars),
        files: union(previous.files, next.files),
        pnpmDeniedBuilds: union(previous.pnpmDeniedBuilds, next.pnpmDeniedBuilds),
        requires: next.requires,
    };
};

/** The hash `add` last recorded for a destination, or `undefined` if it was never tracked. */
const recordedHash = (lock: RegistryLock, itemKey: string, destinationRelative: string): string | undefined =>
    lockItem(lock, itemKey)?.files[destinationRelative];

export type { LockBinding, LockItem, LockManifest, RegistryLock };
export { assertLockWritable, hashContent, LOCK_FILE, lockItem, readLock, recordedHash, recordFile, recordManifest, writeLock };
