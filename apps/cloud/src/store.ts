/**
 * The minimal structural view of the control-plane store the scheduled sweeps
 * and their port-builders read/write — the `.global()` D1 ctx-db, narrowed to
 * the three methods they use. A neutral home (not under `deploy/`), since
 * billing, telemetry, uptime, and deploy all depend on it.
 */
export interface ControlPlaneDatabase {
    // The teardown sweep releases an alias's ownership row once its last
    // deployment is gone. Table first, as every by-id call on the ctx-db takes it.
    delete: (table: string, id: string) => Promise<unknown>;
    findMany: (
        table: string,
        // `limit`/`orderBy` are pass-throughs the underlying ctx-db already honors
        // (the alert sweep bounds its recent-observation read with them).
        //
        // `cursor` — and `continueCursor`/`isDone` coming back — exist because
        // without them a sweep in `src/` COULD NOT drain a table even when it had
        // to. `findMany` answers one page, capped at 1000 rows, so every fleet-wide
        // read here stopped at that boundary and reported success: the overage
        // reconciler under-counted usage and under-debited, the teardown sweep
        // leaked dispatch scripts, the uptime sweep stopped probing. `lunora/`
        // already had `collectAll` for exactly this; the structural store simply
        // had no way to express it.
        args?: {
            cursor?: null | string;
            limit?: number;
            orderBy?: Record<string, "asc" | "desc">[];
            where?: Record<string, unknown>;
        },
    ) => Promise<{ continueCursor?: null | string; isDone?: boolean; page: unknown[] }>;
    insert: (table: string, document: Record<string, unknown>) => Promise<unknown>;
    patch: (table: string, id: string, patch: Record<string, unknown>) => Promise<unknown>;
    /** Compare-and-set patch: applies only while the row matches `where`. */
    patchIf: (table: string, id: string, args: { patch: Record<string, unknown>; where: Record<string, unknown> }) => Promise<{ applied: boolean }>;
}

/** Follow `continueCursor` until the store reports `isDone`. Mirrors `lunora/paginate.ts`'s `collectAll`. */
const MAX_DRAIN_PAGES = 100;

/**
 * Read EVERY row of a table through the structural store, following the cursor.
 *
 * The `src/` counterpart to `lunora/paginate.ts`'s `collectAll`, and it exists for
 * the same reason that one does: a sweep that must visit every organization and
 * reads a single page silently skips everyone past the page cap, while still
 * reporting success. Use this only where the sweep genuinely has to see the whole
 * table — a sweep that wants the oldest or newest rows should say so with
 * `orderBy` + `limit` instead, which is one round trip rather than N.
 *
 * Bounded by {@link MAX_DRAIN_PAGES} so a cursor that never terminates degrades
 * into a truncated read rather than an infinite scheduled invocation.
 */
export const drainTable = async <TRow>(
    database: Pick<ControlPlaneDatabase, "findMany">,
    table: string,
    args: { limit?: number; orderBy?: Record<string, "asc" | "desc">[]; where?: Record<string, unknown> } = {},
    /** Called when the read stopped at the page cap with rows left, for a reader that must not take a truncated read for the whole. */
    onTruncated?: () => void,
): Promise<TRow[]> => {
    const rows: TRow[] = [];
    let cursor: null | string = null;

    for (let index = 0; index < MAX_DRAIN_PAGES; index += 1) {
        // eslint-disable-next-line no-await-in-loop -- keyset pagination is sequential by construction
        const result = await database.findMany(table, { ...args, cursor });

        rows.push(...(result.page as TRow[]));

        if (result.isDone !== false || result.continueCursor === null || result.continueCursor === undefined) {
            break;
        }

        cursor = result.continueCursor;

        if (index === MAX_DRAIN_PAGES - 1) {
            onTruncated?.();
        }
    }

    return rows;
};
