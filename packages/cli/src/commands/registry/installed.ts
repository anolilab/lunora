/**
 * `lunora registry status` and `remove`: what `add` installed, and the way out.
 *
 * `remove` deletes only whole files that the lock proves `add` wrote. It checks
 * every file of every named item before it deletes the first one.
 */
import { existsSync, lstatSync, readdirSync, readFileSync, rmdirSync, statSync, unlinkSync } from "node:fs";

import { dirname, join } from "@visulima/path";
import { ts } from "ts-morph";

import { displaySafe } from "../../../../../shared/display-safe";
import { EXIT_CODE, exitCodeForError } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { CommandResult } from "../../util/output-format";
import type { LockItem, RegistryLock } from "../../util/registry-lock";
import { assertLockWritable, hashContent, LOCK_FILE, lockItem, readLock, writeLock } from "../../util/registry-lock";
import leftoversOf from "./leftovers";
import { CODE_FILE_RE, workerEntryFiles } from "./reconcile";

type RegistryFileState = "edited" | "missing" | "unchanged" | "unsafe" | "untracked";

interface RegistryStatusItem {
    files: { path: string; state: RegistryFileState }[];
    name: string;
    /** Recorded by an older CLI: `remove` refuses until the item is re-added. */
    outdatedRecord: boolean;
    requires: string[];
}

interface RegistryStatusData {
    items: RegistryStatusItem[];
}

interface RegistryRemovalData {
    deleted: string[];
    items: string[];
    kept: { path: string; reason: string }[];
    /** Entries the items asked for in shared files, still there. */
    leftovers: string[];
}

interface StatusCommandOptions {
    cwd?: string;
    logger: Logger;
}

interface RemoveCommandOptions {
    cwd?: string;
    /** Report what would happen and change nothing. */
    dryRun?: boolean;
    /** Delete files with local edits too. */
    force?: boolean;
    logger: Logger;
    names: ReadonlyArray<string>;
}

/** Never deleted, whatever an item or the lock claims: the project shares them. */
const PROTECTED_FILES = new Set([`lunora/${LOCK_FILE}`, "lunora/schema.ts"]);

/**
 * Compare paths the way a case-insensitive filesystem does, so `Core.ts` and
 * `core.ts` count as one file. Upper-casing first folds what lower-casing alone
 * leaves apart, such as U+017F and "s".
 */
const pathKey = (path: string): string => path.normalize("NFC").toUpperCase().toLowerCase();

/** Every file an item has a claim on: what it declares, and what `add` ever wrote for it. */
const itemPaths = (item: LockItem): string[] => [
    ...new Map([...(item.manifest?.files ?? []), ...Object.keys(item.files)].map((path) => [pathKey(path), path])).values(),
];

const usersOf = (items: ReadonlyArray<[string, LockItem]>, path: string): [string, LockItem][] =>
    items.filter(([, item]) => itemPaths(item).some((candidate) => pathKey(candidate) === pathKey(path)));

/**
 * The state of one recorded file. `unsafe` is anything that is not a regular file
 * reached through real directories: deleting through a symlink could leave the
 * project.
 */
const inspectFile = (lock: RegistryLock, projectRoot: string, path: string): RegistryFileState => {
    const segments = path.split("/");

    for (let depth = 1; depth <= segments.length; depth += 1) {
        const stats = lstatSync(join(projectRoot, ...segments.slice(0, depth)), { throwIfNoEntry: false });

        if (stats === undefined) {
            return "missing";
        }

        if (depth < segments.length ? !stats.isDirectory() : !stats.isFile()) {
            return "unsafe";
        }
    }

    // Any item's hash counts: items that share a file record it separately, and
    // only the one that wrote it last holds the current bytes.
    const hashes = new Set(
        Object.values(lock.items).flatMap((item) =>
            Object.entries(item.files)
                .filter(([candidate]) => pathKey(candidate) === pathKey(path))
                .map(([, hash]) => hash),
        ),
    );

    if (hashes.size === 0) {
        return "untracked";
    }

    return hashes.has(hashContent(readFileSync(join(projectRoot, path), "utf8"))) ? "unchanged" : "edited";
};

const moduleKey = (path: string): string => pathKey(path.replace(CODE_FILE_RE, ""));

/**
 * Which `candidates` are still imported by the `roots` — the files that stay —
 * directly or through one another. Maps each to the file importing it.
 */
const stillImported = (projectRoot: string, roots: ReadonlyArray<string>, candidates: ReadonlyArray<string>): Map<string, string> => {
    const imported = new Map<string, string>();
    const queue = [...new Set(roots)];

    for (const importer of queue) {
        if (statSync(join(projectRoot, importer), { throwIfNoEntry: false })?.isFile() !== true) {
            continue;
        }

        const { importedFiles } = ts.preProcessFile(readFileSync(join(projectRoot, importer), "utf8"), true, true);

        for (const { fileName } of importedFiles.filter((file) => file.fileName.startsWith("."))) {
            const target = moduleKey(join(dirname(importer), fileName));

            for (const candidate of candidates) {
                const key = moduleKey(candidate);

                if (!imported.has(candidate) && (key === target || key === `${target}/index`)) {
                    imported.set(candidate, importer);
                    queue.push(candidate);
                }
            }
        }
    }

    return imported;
};

interface RemovalPlan {
    blocked: { path: string; reason: string }[];
    deleted: string[];
    kept: { path: string; reason: string }[];
}

/** A file's fate before looking at what imports it; `undefined` when there is nothing to do. */
type Verdict = { blocked: string } | { kept: string } | { owned: RegistryFileState } | undefined;

const judgeFile = (lock: RegistryLock, projectRoot: string, path: string, remaining: ReadonlyArray<[string, LockItem]>): Verdict => {
    const users = usersOf(remaining, path);

    if (users.length > 0) {
        return { kept: `still used by ${users.map(([name]) => name).join(", ")}` };
    }

    if (PROTECTED_FILES.has(pathKey(path))) {
        return { kept: "a shared project file" };
    }

    const state = inspectFile(lock, projectRoot, path);

    if (state === "unsafe") {
        return { blocked: "is not a regular file, or is reached through a symlink" };
    }

    if (state === "untracked") {
        return { kept: "lunora did not write it" };
    }

    return state === "missing" ? undefined : { owned: state };
};

/** Sort every file of the items being removed into delete, keep or block. Reads only. */
const planRemoval = (
    lock: RegistryLock,
    projectRoot: string,
    removed: ReadonlyArray<[string, LockItem]>,
    remaining: ReadonlyArray<[string, LockItem]>,
    force: boolean,
): RemovalPlan => {
    const plan: RemovalPlan = { blocked: [], deleted: [], kept: [] };
    const owned: { path: string; state: RegistryFileState }[] = [];
    const paths = new Map(removed.flatMap(([, item]) => itemPaths(item)).map((path) => [pathKey(path), path]));

    for (const path of paths.values()) {
        // `add` wrote this beside an edited file; nothing records whether it was edited since.
        if (existsSync(join(projectRoot, `${path}.new`))) {
            plan.kept.push({ path: `${path}.new`, reason: "an incoming copy an earlier add left beside a file you had edited" });
        }

        const verdict = judgeFile(lock, projectRoot, path, remaining);

        if (verdict === undefined) {
            continue;
        }

        if ("kept" in verdict) {
            plan.kept.push({ path, reason: verdict.kept });
        } else if ("blocked" in verdict) {
            plan.blocked.push({ path, reason: verdict.blocked });
        } else {
            owned.push({ path, state: verdict.owned });
        }
    }

    // Whatever stays after the removal must still resolve its imports.
    const roots = [
        "lunora/schema.ts",
        ...workerEntryFiles(projectRoot),
        ...remaining.flatMap(([, item]) => itemPaths(item)),
        ...plan.kept.map(({ path }) => path),
    ];
    const imported = stillImported(
        projectRoot,
        roots,
        owned.map(({ path }) => path),
    );

    for (const { path, state } of owned) {
        const importer = imported.get(path);

        if (importer !== undefined) {
            plan.kept.push({ path, reason: `${importer} still imports it` });
        } else if (state === "edited" && !force) {
            plan.blocked.push({ path, reason: "has local edits (--force deletes it)" });
        } else {
            plan.deleted.push(path);
        }
    }

    return plan;
};

/** Delete one file and any directory below `lunora/` that this leaves empty. */
const deleteFile = (projectRoot: string, path: string): void => {
    unlinkSync(join(projectRoot, path));

    for (let directory = dirname(path); directory !== "lunora"; directory = dirname(directory)) {
        const absolute = join(projectRoot, directory);

        if (readdirSync(absolute).length > 0) {
            return;
        }

        rmdirSync(absolute);
    }
};

/**
 * Hand a shared file's hash to the items that keep using it. An item whose `add`
 * skipped the file has none of its own, and without one the file would read as
 * never written by lunora once the writer is gone.
 */
const handOverHashes = (
    lock: RegistryLock,
    projectRoot: string,
    removed: ReadonlyArray<[string, LockItem]>,
    remaining: ReadonlyArray<[string, LockItem]>,
): void => {
    for (const [path, hash] of removed.flatMap(([, item]) => Object.entries(item.files))) {
        const state = inspectFile(lock, projectRoot, path);
        const isCurrent = (state === "unchanged" || state === "edited") && hashContent(readFileSync(join(projectRoot, path), "utf8")) === hash;

        for (const [, user] of usersOf(remaining, path)) {
            if (isCurrent || user.files[path] === undefined) {
                user.files[path] = hash;
            }
        }
    }
};

const statusOf = (lock: RegistryLock, projectRoot: string): RegistryStatusItem[] =>
    Object.entries(lock.items)
        .toSorted(([a], [b]) => a.localeCompare(b))
        .map(([name, item]) => {
            return {
                files: itemPaths(item)
                    .toSorted((a, b) => a.localeCompare(b))
                    .map((path) => {
                        return { path, state: inspectFile(lock, projectRoot, path) };
                    }),
                name,
                outdatedRecord: item.manifest === undefined,
                requires: item.manifest?.requires ?? [],
            };
        });

const failure = <TData>(logger: Logger, message: string, code: number = EXIT_CODE.USAGE): CommandResult<TData> => {
    const safe = displaySafe(message);

    logger.error(safe);

    return { code, error: safe };
};

/** `lunora registry status`: the installed items and the state of each of their files. */
// eslint-disable-next-line @typescript-eslint/require-await -- uniform async command contract with the other registry commands
const runRegistryStatusCommand = async (options: StatusCommandOptions): Promise<CommandResult<RegistryStatusData>> => {
    const { logger } = options;
    const cwd = options.cwd ?? process.cwd();

    try {
        const items = statusOf(readLock(cwd), cwd);

        if (items.length === 0) {
            logger.info("no registry items recorded in lunora/.lunora-registry.json");
        }

        for (const item of items) {
            logger.info(displaySafe(item.name));

            for (const file of item.files) {
                logger.info(`  ${file.state.padEnd(10)} ${displaySafe(file.path)}`);
            }

            if (item.outdatedRecord) {
                logger.warn(displaySafe(`  recorded by an older CLI: run \`lunora registry add ${item.name}\` before removing any item`));
            }
        }

        return { code: 0, data: { items } };
    } catch (error) {
        return failure(logger, `status failed: ${error instanceof Error ? error.message : String(error)}`, exitCodeForError(error));
    }
};

/** Why the named items cannot be removed at all, before any file is looked at. */
const refusalFor = (lock: RegistryLock, names: ReadonlyArray<string>): { code: number; message: string } | undefined => {
    const missing = names.filter((name) => lockItem(lock, name) === undefined);

    if (missing.length > 0) {
        return { code: EXIT_CODE.NOT_FOUND, message: `remove: not installed: ${missing.join(", ")} (see \`lunora registry status\`)` };
    }

    // Any outdated record blocks, not only a named one: what it uses and requires is unknown.
    const outdated = Object.entries(lock.items)
        .filter(([, item]) => item.manifest === undefined)
        .map(([name]) => name);

    if (outdated.length > 0) {
        return {
            code: EXIT_CODE.USAGE,
            message: `remove: nothing was removed. lunora/.lunora-registry.json was written by an older CLI and does not say what these items use or require: ${outdated.join(", ")}. Run \`lunora registry add ${outdated.join(" ")}\` first (with the same --from/--source, if any), or delete their entries if you already removed their files by hand.`,
        };
    }

    const dependents = Object.entries(lock.items).flatMap(([name, item]) => {
        const needed = names.includes(name) ? [] : (item.manifest?.requires ?? []).filter((requirement) => names.includes(requirement));

        return needed.length === 0 ? [] : [`${name} requires ${needed.join(", ")}`];
    });

    if (dependents.length > 0) {
        return {
            code: EXIT_CODE.USAGE,
            message: `remove: nothing was removed: ${dependents.join("; ")}. Name the dependent items in the same command to remove them too.`,
        };
    }

    return undefined;
};

const collectLeftovers = (projectRoot: string, removed: ReadonlyArray<[string, LockItem]>, remaining: ReadonlyArray<[string, LockItem]>): string[] => {
    const describe = ([name, item]: [string, LockItem]): string[] => (item.manifest === undefined ? [] : leftoversOf(projectRoot, name, item.manifest));
    const elsewhere = remaining.map((entry) => [entry[0], new Set(describe(entry))] as const);

    return [...new Set(removed.flatMap((entry) => describe(entry)))].map((leftover) => {
        const users = elsewhere.filter(([, declared]) => declared.has(leftover)).map(([name]) => name);

        return users.length === 0 ? leftover : `${leftover} (also used by ${users.join(", ")})`;
    });
};

const reportRemoval = (logger: Logger, data: RegistryRemovalData, dryRun: boolean): void => {
    for (const path of data.deleted) {
        logger.info(`${dryRun ? "would delete" : "deleted"} ${displaySafe(path)}`);
    }

    for (const { path, reason } of data.kept) {
        logger.warn(displaySafe(`kept ${path}: ${reason}`));
    }

    if (data.leftovers.length > 0) {
        logger.warn("left in shared files, remove by hand what nothing else needs:");

        for (const leftover of data.leftovers) {
            logger.warn(`  ${displaySafe(leftover)}`);
        }
    }

    if (dryRun) {
        logger.info("dry-run: nothing was changed");

        return;
    }

    logger.success(`remove complete: ${String(data.deleted.length)} deleted, ${String(data.kept.length)} kept`);
    logger.info("next step: lunora codegen");
};

/** `lunora registry remove`: delete the named items' files, all of them or none. */
// eslint-disable-next-line @typescript-eslint/require-await -- uniform async command contract with the other registry commands
const runRegistryRemoveCommand = async (options: RemoveCommandOptions): Promise<CommandResult<RegistryRemovalData>> => {
    const { logger } = options;
    const cwd = options.cwd ?? process.cwd();
    const names = [...new Set(options.names)];

    if (names.length === 0) {
        return failure(logger, "remove requires at least one item name. Usage: lunora registry remove <name> [...names]");
    }

    try {
        const lock = readLock(cwd);
        const refusal = refusalFor(lock, names);

        if (refusal !== undefined) {
            return failure(logger, refusal.message, refusal.code);
        }

        const entries = Object.entries(lock.items);
        const removed = entries.filter(([name]) => names.includes(name));
        const remaining = entries.filter(([name]) => !names.includes(name));
        const plan = planRemoval(lock, cwd, removed, remaining, options.force === true);

        if (plan.blocked.length > 0) {
            // One line per file on the terminal; the envelope carries them all in one string.
            const reasons = plan.blocked.map(({ path, reason }) => displaySafe(`${path} ${reason}`));

            for (const reason of reasons) {
                logger.error(reason);
            }

            logger.error("remove: nothing was removed");

            return { code: EXIT_CODE.USAGE, error: `remove: nothing was removed: ${reasons.join("; ")}` };
        }

        // Read before deleting, so an unreadable shared file fails with the project intact.
        const data: RegistryRemovalData = {
            deleted: plan.deleted,
            items: names,
            kept: plan.kept,
            leftovers: collectLeftovers(cwd, removed, remaining),
        };

        if (options.dryRun !== true) {
            // The lock is written last: after a failed delete, re-running finds
            // the files already gone as `missing` and finishes. A lock that cannot
            // be written is refused before anything is deleted.
            assertLockWritable(cwd);

            for (const path of plan.deleted) {
                deleteFile(cwd, path);
            }

            handOverHashes(lock, cwd, removed, remaining);
            writeLock(cwd, { ...lock, items: Object.fromEntries(remaining) });
        }

        reportRemoval(logger, data, options.dryRun === true);

        return { code: 0, data };
    } catch (error) {
        return failure(logger, `remove failed: ${error instanceof Error ? error.message : String(error)}`, exitCodeForError(error));
    }
};

export type { RegistryFileState, RegistryRemovalData, RegistryStatusData, RegistryStatusItem, RemoveCommandOptions, StatusCommandOptions };
export { runRegistryRemoveCommand, runRegistryStatusCommand };
