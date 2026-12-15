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
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import { DEV_STATE_DIR } from "@lunora/config/cli";
import { join } from "@visulima/path";

const PULLED_SNAPSHOT_FILE: string = join(DEV_STATE_DIR, "pulled-snapshot.json");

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

/** The recorded pulls, oldest first, or none when there is no record or it does not parse: it only feeds a banner line. */
const readPulledSnapshots = (cwd: string): PulledSnapshot[] => {
    try {
        const parsed = JSON.parse(readFileSync(join(cwd, PULLED_SNAPSHOT_FILE), "utf8")) as { snapshots?: unknown };

        return Array.isArray(parsed.snapshots)
            ? parsed.snapshots
                  .filter((entry) => isSnapshot(entry))
                  .map(({ from, incomplete, pulledAt, rows, source }) => {
                      return { from, ...(incomplete === true ? { incomplete } : {}), pulledAt, rows, source };
                  })
            : [];
    } catch {
        return [];
    }
};

/** Record a pull, replacing an earlier entry for the same source worker and keeping every other source's. */
const writePulledSnapshot = (cwd: string, snapshot: PulledSnapshot): void => {
    const snapshots = [...readPulledSnapshots(cwd).filter((entry) => entry.source !== snapshot.source), snapshot];

    mkdirSync(join(cwd, DEV_STATE_DIR), { recursive: true });
    writeFileSync(join(cwd, PULLED_SNAPSHOT_FILE), `${JSON.stringify({ snapshots }, undefined, 4)}\n`, "utf8");
};

/** `lunora reset` wipes the rows the record describes, so the record goes with them. */
const clearPulledSnapshot = (cwd: string): void => {
    rmSync(join(cwd, PULLED_SNAPSHOT_FILE), { force: true });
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
export { clearPulledSnapshot, describePulledSnapshots, PULLED_SNAPSHOT_FILE, readPulledSnapshots, writePulledSnapshot };
