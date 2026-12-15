/**
 * The record `lunora pull` leaves beside the dev-server state, so `lunora dev` can say on every start that the
 * local shard data is a copy of a deployed environment. Without it, a developer who pulled production last week
 * reads those rows in Studio as their own test data and cannot tell where they came from.
 *
 * One entry per source worker, kept until `lunora reset`: a `--tables` pull from staging leaves the production
 * rows of every other table in place, so the latest pull alone cannot say where the local data came from.
 *
 * Public identifiers only (environment name, worker origin, counts): `.lunora/` is gitignored, but the record
 * still must never carry the token or any row.
 *
 * Each source has its own file, written to a temp name and renamed into place: two pulls from different sources
 * never rewrite each other's entry, and a write that fails or is interrupted leaves the previous record whole.
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

import { DEV_STATE_DIR } from "@lunora/config/cli";
import { join } from "@visulima/path";

const PULLED_SNAPSHOT_DIR: string = join(DEV_STATE_DIR, "pulled-snapshots");

interface PulledSnapshot {
    /** The environment the user named with `--from`. */
    from: string;

    /**
     * The tables a pull from this source stopped part-way through: set while it writes, and kept until a later pull
     * from the same source replaces those tables, since one that replaced other tables repaired none of them.
     */
    incomplete?: string[];
    /** ISO-8601 time the snapshot was taken. */
    pulledAt: string;
    rows: number;
    /** Origin of the deployed worker the rows were read from. */
    source: string;
}

const isSnapshot = (value: unknown): value is Omit<PulledSnapshot, "incomplete"> & { incomplete?: unknown } => {
    const entry = value as Partial<PulledSnapshot> | null;

    return (
        typeof entry === "object" &&
        entry !== null &&
        typeof entry.from === "string" &&
        typeof entry.pulledAt === "string" &&
        typeof entry.source === "string" &&
        typeof entry.rows === "number"
    );
};

/** One source's record, or `undefined` when it does not parse: it only feeds a banner line. */
const readSnapshot = (path: string): PulledSnapshot | undefined => {
    try {
        const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;

        if (!isSnapshot(parsed)) {
            return undefined;
        }

        const { from, incomplete, pulledAt, rows, source } = parsed;
        const tables = Array.isArray(incomplete) ? incomplete.filter((table): table is string => typeof table === "string") : [];

        return { from, ...(tables.length > 0 ? { incomplete: tables } : {}), pulledAt, rows, source };
    } catch {
        return undefined;
    }
};

/** The recorded pulls, oldest first, or none when there is no record. */
const readPulledSnapshots = (cwd: string): PulledSnapshot[] => {
    const directory = join(cwd, PULLED_SNAPSHOT_DIR);
    let names: string[];

    try {
        names = readdirSync(directory);
    } catch {
        return [];
    }

    return names
        .filter((name) => name.endsWith(".json"))
        .flatMap((name) => readSnapshot(join(directory, name)) ?? [])
        .toSorted((a, b) => a.pulledAt.localeCompare(b.pulledAt));
};

const snapshotPath = (cwd: string, source: string): string =>
    join(cwd, PULLED_SNAPSHOT_DIR, `${createHash("sha256").update(source).digest("hex").slice(0, 16)}.json`);

/** The tables an earlier pull from `source` left incomplete that a pull of `tables` does not replace. */
const unrepairedTables = (cwd: string, source: string, tables: ReadonlyArray<string>): string[] =>
    (readSnapshot(snapshotPath(cwd, source))?.incomplete ?? []).filter((table) => !tables.includes(table));

/** Record a pull, replacing an earlier entry for the same source worker and leaving every other source's file alone. */
const writePulledSnapshot = (cwd: string, snapshot: PulledSnapshot): void => {
    const directory = join(cwd, PULLED_SNAPSHOT_DIR);
    const path = snapshotPath(cwd, snapshot.source);
    // Not `.json`, so a reader never takes a half-written temp for a record.
    const temporary = `${path}.${String(process.pid)}-${randomBytes(6).toString("hex")}.tmp`;

    mkdirSync(directory, { recursive: true });

    try {
        const { incomplete, ...complete } = snapshot;

        writeFileSync(temporary, `${JSON.stringify(incomplete?.length ? snapshot : complete, undefined, 4)}\n`, { encoding: "utf8", flag: "wx" });
        renameSync(temporary, path);
    } catch (error: unknown) {
        rmSync(temporary, { force: true });

        throw error;
    }
};

/** `lunora reset` wipes the rows the record describes, so the record goes with them. */
const clearPulledSnapshot = (cwd: string): void => {
    rmSync(join(cwd, PULLED_SNAPSHOT_DIR), { force: true, recursive: true });
};

/** The `lunora dev` banner row for the recorded pulls. */
const describePulledSnapshots = (snapshots: ReadonlyArray<PulledSnapshot>): string =>
    `snapshot of ${snapshots
        .map(
            (snapshot) =>
                `${snapshot.from} (${snapshot.source}), ${String(snapshot.rows)} rows pulled ${snapshot.pulledAt}${snapshot.incomplete === undefined ? "" : ` (incomplete: a pull stopped part-way through ${snapshot.incomplete.join(", ")})`}`,
        )
        .join("; ")}`;

export type { PulledSnapshot };
export { clearPulledSnapshot, describePulledSnapshots, PULLED_SNAPSHOT_DIR, readPulledSnapshots, unrepairedTables, writePulledSnapshot };
