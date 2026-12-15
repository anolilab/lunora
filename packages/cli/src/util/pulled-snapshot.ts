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
    /** Set while the pull is writing, and left when it failed or was interrupted part-way. */
    incomplete?: true;
    /** ISO-8601 time the snapshot was taken. */
    pulledAt: string;
    rows: number;
    /** Origin of the deployed worker the rows were read from. */
    source: string;
}

const isSnapshot = (value: unknown): value is PulledSnapshot => {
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

        return { from, ...(incomplete === true ? { incomplete } : {}), pulledAt, rows, source };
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

/** Record a pull, replacing an earlier entry for the same source worker and leaving every other source's file alone. */
const writePulledSnapshot = (cwd: string, snapshot: PulledSnapshot): void => {
    const directory = join(cwd, PULLED_SNAPSHOT_DIR);
    const path = join(directory, `${createHash("sha256").update(snapshot.source).digest("hex").slice(0, 16)}.json`);
    // Not `.json`, so a reader never takes a half-written temp for a record.
    const temporary = `${path}.${String(process.pid)}-${randomBytes(6).toString("hex")}.tmp`;

    mkdirSync(directory, { recursive: true });

    try {
        writeFileSync(temporary, `${JSON.stringify(snapshot, undefined, 4)}\n`, { encoding: "utf8", flag: "wx" });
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
                `${snapshot.from} (${snapshot.source}), ${String(snapshot.rows)} rows pulled ${snapshot.pulledAt}${snapshot.incomplete === true ? " (incomplete: the pull stopped part-way)" : ""}`,
        )
        .join("; ")}`;

export type { PulledSnapshot };
export { clearPulledSnapshot, describePulledSnapshots, PULLED_SNAPSHOT_DIR, readPulledSnapshots, writePulledSnapshot };
