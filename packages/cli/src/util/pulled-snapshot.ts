/**
 * The record `lunora pull` leaves beside the dev-server state, so `lunora dev` can say on every start that the
 * local shard data is a copy of a deployed environment. Without it, a developer who pulled production last week
 * reads those rows in Studio as their own test data and cannot tell where they came from.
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
    /** ISO-8601 time the snapshot was taken. */
    pulledAt: string;
    rows: number;
    /** Origin of the deployed worker the rows were read from. */
    source: string;
}

const writePulledSnapshot = (cwd: string, snapshot: PulledSnapshot): void => {
    mkdirSync(join(cwd, DEV_STATE_DIR), { recursive: true });
    writeFileSync(join(cwd, PULLED_SNAPSHOT_FILE), `${JSON.stringify(snapshot, undefined, 4)}\n`, "utf8");
};

/** The record, or `undefined` when there is none or it does not parse: it only feeds a banner line. */
const readPulledSnapshot = (cwd: string): PulledSnapshot | undefined => {
    try {
        const parsed = JSON.parse(readFileSync(join(cwd, PULLED_SNAPSHOT_FILE), "utf8")) as Partial<PulledSnapshot>;

        if (typeof parsed.from !== "string" || typeof parsed.pulledAt !== "string" || typeof parsed.source !== "string" || typeof parsed.rows !== "number") {
            return undefined;
        }

        return { from: parsed.from, pulledAt: parsed.pulledAt, rows: parsed.rows, source: parsed.source };
    } catch {
        return undefined;
    }
};

/** `lunora reset` wipes the rows the record describes, so the record goes with them. */
const clearPulledSnapshot = (cwd: string): void => {
    rmSync(join(cwd, PULLED_SNAPSHOT_FILE), { force: true });
};

/** The `lunora dev` banner row for a pulled snapshot. */
const describePulledSnapshot = (snapshot: PulledSnapshot): string =>
    `snapshot of ${snapshot.from} (${snapshot.source}), ${String(snapshot.rows)} rows pulled ${snapshot.pulledAt}; writes stay local`;

export type { PulledSnapshot };
export { clearPulledSnapshot, describePulledSnapshot, PULLED_SNAPSHOT_FILE, readPulledSnapshot, writePulledSnapshot };
