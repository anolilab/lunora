/**
 * The stamp is the record of what a `sdk generate` run wrote, and regeneration
 * uses it to decide what to delete. The stamp sits in the user's tree and can be
 * edited or planted, so listing a path is not enough: a file is only removed when
 * its current content still hashes to what the CLI recorded writing. A missing,
 * older or garbled stamp therefore prunes nothing — the cost of a stale file is
 * far lower than the cost of deleting something the user wrote.
 */

import { createHash } from "node:crypto";
import type { Stats } from "node:fs";
import { existsSync, lstatSync, readFileSync, realpathSync, statSync, unlinkSync } from "node:fs";
import { dirname, isAbsolute, join, normalize, resolve, sep } from "node:path";

import { compareCodeUnits } from "../../../../../shared/compare-code-units";
import { resolveCliVersion } from "../../util/cli-manifest";
import { writeFileInside } from "../../util/no-follow-write";

/** The sidecar recording which transport vintage the output holds, and what it wrote. */
const STAMP_FILE = "lunora-transport.json";

/**
 * Bumped whenever the stamp's shape changes. A reader that finds any other value
 * treats the stamp as absent, which is what makes an older run's stamp safe.
 */
const STAMP_FORMAT = 3;

/**
 * Format 2 listed files without hashes. Its entries are still read so a stale file
 * is reported, but none can be verified, so none is deleted.
 */
const UNVERIFIED_STAMP_FORMAT = 2;

/** What a completed vendoring recorded. */
interface VendorResult {
    /** The ref the transport actually came from. */
    ref: string;
    /** Where it came from: the giget base, or the local `--from` directory. */
    source: string;
    /** Paths the transport wrote, relative to the output directory, sorted. */
    transportFiles: ReadonlyArray<string>;
    /** True when the ref above is the running CLI's own release tag. */
    versionMatched: boolean;
}

/** The two lists a stamp carries. Both are relative to the output directory. */
interface StampFiles {
    /** Files the generator emitted. */
    generatedFiles: ReadonlyArray<string>;
    /** Files the vendored transport contributed. */
    transportFiles: ReadonlyArray<string>;
}

/** A previous run's lists, plus the content hash recorded for each file it wrote. */
interface RecordedStamp extends StampFiles {
    /** Path as listed → sha256 hex of what was written. Empty for a format-2 stamp. */
    hashes: ReadonlyMap<string, string>;
}

interface PruneResult {
    deleted: string[];
    refused: { path: string; reason: string }[];
}

const byPath = (a: string, b: string): number => compareCodeUnits(a, b);

const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === "string");

const contentHash = (absolute: string): string => createHash("sha256").update(readFileSync(absolute)).digest("hex");

const readHashes = (value: unknown): Map<string, string> | undefined => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
        return undefined;
    }

    const entries = Object.entries(value as Record<string, unknown>);

    return entries.every(([, hash]) => typeof hash === "string") ? new Map(entries as [string, string][]) : undefined;
};

/**
 * The previous run's file lists and hashes, or `undefined` when there is nothing to
 * prune against: no stamp, an unknown format, or a file that does not parse.
 */
const readStamp = (outputDirectory: string): RecordedStamp | undefined => {
    const path = join(outputDirectory, STAMP_FILE);

    if (!existsSync(path)) {
        return undefined;
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(readFileSync(path, "utf8"));
    } catch {
        return undefined;
    }

    if (parsed === null || typeof parsed !== "object") {
        return undefined;
    }

    const { format, generatedFiles, hashes, transportFiles } = parsed as Record<string, unknown>;

    if (!isStringArray(generatedFiles) || !isStringArray(transportFiles)) {
        return undefined;
    }

    if (format === UNVERIFIED_STAMP_FORMAT) {
        return { generatedFiles, hashes: new Map(), transportFiles };
    }

    const recorded = format === STAMP_FORMAT ? readHashes(hashes) : undefined;

    return recorded === undefined ? undefined : { generatedFiles, hashes: recorded, transportFiles };
};

/** Hash each listed file as it is on disk now; one that cannot be read gets no hash and so is never pruned. */
const hashWrittenFiles = (outputDirectory: string, paths: ReadonlyArray<string>): Record<string, string> => {
    const hashes: Record<string, string> = {};

    for (const path of [...paths].toSorted(byPath)) {
        try {
            hashes[path] = contentHash(resolve(outputDirectory, path));
        } catch {
            // Left unhashed: the next run will report it rather than delete it.
        }
    }

    return hashes;
};

/**
 * Write the stamp beside the output. Called last, after the generated files are
 * on disk, so a run that fails part-way keeps the previous stamp and the next
 * run can still prune what the failed one left behind.
 *
 * Copy-in trades upgrades for independence: there is no version to bump, so the
 * only way to know which protocol a vendored transport speaks is to record it at
 * copy time. `versionMatched` is the field that matters — it answers whether the
 * transport and the surface above it came from one release, which is exactly what
 * the fallback path can silently break.
 */
const writeStamp = (options: {
    generatedFiles: ReadonlyArray<string>;
    language: string;
    outputDirectory: string;
    result: VendorResult;
    /** The directory below which no path component may be a symlink. */
    writeRoot: string;
}): void => {
    const { generatedFiles, language, outputDirectory, result, writeRoot } = options;
    const stamp = {
        cliVersion: resolveCliVersion(),
        format: STAMP_FORMAT,
        generatedFiles: [...generatedFiles].toSorted(byPath),
        hashes: hashWrittenFiles(outputDirectory, [...result.transportFiles, ...generatedFiles]),
        language,
        note: result.versionMatched
            ? "Vendored by `lunora sdk generate` at the ref matching the CLI that generated the surface beside it. Regenerate with a newer CLI to upgrade."
            : "Vendored by `lunora sdk generate` from a ref that is NOT this CLI's release tag, so the transport and the generated surface may be different protocol vintages.",
        ref: result.ref,
        source: result.source,
        transportFiles: [...result.transportFiles].toSorted(byPath),
        versionMatched: result.versionMatched,
    };

    writeFileInside(writeRoot, join(outputDirectory, STAMP_FILE), `${JSON.stringify(stamp, undefined, 4)}\n`);
};

/** The comparable form of a stamp entry; a non-string has none and so matches nothing. */
const pathKey = (path: unknown): string | undefined => (typeof path === "string" ? normalize(path) : undefined);

/** True when `child` is `root` or sits beneath it. A bare prefix test would let `/a/bc` pass for `/a/b`. */
const isInside = (root: string, child: string): boolean => child === root || child.startsWith(`${root}${sep}`);

type Verdict = { absolute: string; identity: string; kind: "delete" } | { kind: "refuse"; reason: string } | { kind: "skip" };

/** Device and inode: two spellings name one file exactly when these match. */
const fileIdentity = (stats: Stats): string => `${String(stats.dev)}:${String(stats.ino)}`;

/** A path that is gone is skipped; one that could not be inspected (EACCES, …) is refused, so it stays reported. */
const inspectionFailure = (error: unknown): Verdict => {
    const { code } = error as NodeJS.ErrnoException;

    return code === "ENOENT" || code === "ENOTDIR" ? { kind: "skip" } : { kind: "refuse", reason: `could not be inspected (${code ?? "unknown error"})` };
};

/**
 * Decide whether one previously-written path may be deleted. Every check must
 * pass; the order matters because the later ones touch the filesystem and assume
 * the earlier ones have already kept the path inside the output directory.
 */
const judge = (outputDirectory: string, candidate: unknown): Verdict => {
    if (typeof candidate !== "string" || candidate.length === 0 || isAbsolute(candidate)) {
        return { kind: "refuse", reason: "is not a relative path" };
    }

    const normalized = normalize(candidate);

    if (normalized.split(sep).includes("..")) {
        return { kind: "refuse", reason: "escapes the output directory" };
    }

    const absolute = resolve(outputDirectory, normalized);

    if (!isInside(outputDirectory, absolute)) {
        return { kind: "refuse", reason: "resolves outside the output directory" };
    }

    // A symlinked parent redirects the delete to another directory, even one inside the
    // output directory that holds the user's own files, so the resolved parent must be the
    // lexical one. The parent is resolved, not the file, because the file itself may be a
    // symlink that lstat must see as one.
    let parentReal: string;

    try {
        parentReal = realpathSync(dirname(absolute));
    } catch (error) {
        // A missing parent means a missing file; any other failure must not drop the path from the stamp.
        return inspectionFailure(error);
    }

    if (parentReal !== resolve(realpathSync(outputDirectory), dirname(normalized))) {
        return { kind: "refuse", reason: "its parent directory is reached through a symlink" };
    }

    let stats: Stats;

    try {
        stats = lstatSync(absolute);
    } catch (error) {
        return inspectionFailure(error);
    }

    if (stats.isSymbolicLink()) {
        return { kind: "refuse", reason: "is a symlink" };
    }

    if (!stats.isFile()) {
        return { kind: "refuse", reason: "is not a regular file" };
    }

    return { absolute, identity: fileIdentity(stats), kind: "delete" };
};

/** The identities of the files the current run wrote, so another spelling of one is never deleted. */
const keptFileIdentities = (outputDirectory: string, current: StampFiles): Set<string> => {
    const identities = new Set<string>();

    for (const path of [...current.transportFiles, ...current.generatedFiles]) {
        try {
            identities.add(fileIdentity(statSync(resolve(outputDirectory, path))));
        } catch {
            // Not on disk, so no candidate can be another name for it.
        }
    }

    return identities;
};

const deleteCandidate = (result: PruneResult, candidate: string, absolute: string): void => {
    try {
        unlinkSync(absolute);
        result.deleted.push(candidate);
    } catch (error) {
        // A read-only or locked file must not abort the run before the new stamp is written.
        result.refused.push({ path: candidate, reason: `could not be deleted (${(error as NodeJS.ErrnoException).code ?? "unknown error"})` });
    }
};

/**
 * The stamp's say-so is not ownership: only a file whose content still matches the
 * hash the CLI recorded is one it wrote and nobody has touched since.
 */
const verifyOwnership = (previous: RecordedStamp, candidate: string, absolute: string): string | undefined => {
    const recorded = previous.hashes.get(candidate);

    if (recorded === undefined) {
        return "has no recorded content hash, so it cannot be verified as generated";
    }

    let actual: string;

    try {
        actual = contentHash(absolute);
    } catch (error) {
        return `could not be read (${(error as NodeJS.ErrnoException).code ?? "unknown error"})`;
    }

    return actual === recorded ? undefined : "has changed since it was generated";
};

/**
 * Delete the files the previous run wrote and this one did not. Files the current
 * run still produces are kept, and so is anything a stamp never listed or whose
 * content no longer matches its recorded hash. Only files are removed; a directory
 * a previous run created stays, since the user may have put things beside the
 * generated ones.
 */
const pruneStale = (outputDirectory: string, previous: RecordedStamp | undefined, current: StampFiles): PruneResult => {
    const result: PruneResult = { deleted: [], refused: [] };

    if (previous === undefined) {
        return result;
    }

    // Compared by normalized path: a stamp may spell `lib/./a.dart` for the `lib/a.dart`
    // the run just wrote, and judge deletes the normalized path, so the raw spellings
    // would let a file the current run produced be deleted.
    const kept = new Set([...current.transportFiles, ...current.generatedFiles].map((path) => pathKey(path)).filter((key) => key !== undefined));
    const candidates = new Set([...previous.transportFiles, ...previous.generatedFiles]);
    // The string compare above misses spellings that still reach a file this run wrote: a
    // trailing slash, or another case on a case-insensitive filesystem.
    const keptFiles = keptFileIdentities(outputDirectory, current);

    for (const candidate of [...candidates].toSorted(byPath)) {
        // The stamp is rewritten at the end of the run, so pruning it would be
        // harmless, but a stamp that deletes itself is a bad thing to rely on.
        const key = pathKey(candidate);

        if ((key !== undefined && kept.has(key)) || key === STAMP_FILE) {
            continue;
        }

        const verdict = judge(outputDirectory, candidate);

        if (verdict.kind === "delete") {
            if (keptFiles.has(verdict.identity)) {
                continue;
            }

            const unverified = verifyOwnership(previous, candidate, verdict.absolute);

            if (unverified === undefined) {
                deleteCandidate(result, candidate, verdict.absolute);
            } else {
                result.refused.push({ path: candidate, reason: unverified });
            }
        } else if (verdict.kind === "refuse") {
            result.refused.push({ path: candidate, reason: verdict.reason });
        }
    }

    return result;
};

export type { PruneResult, RecordedStamp, StampFiles, VendorResult };
export { pruneStale, readStamp, STAMP_FILE, writeStamp };
