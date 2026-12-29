import type { MutationCtx } from "../../lunora/_generated/server";

/**
 * A `ctx` double for driving control-plane mutations through `.handler(ctx, args)`.
 *
 * Shared, and modelling the store's REFUSALS rather than only its writes. Every
 * suite here had rolled its own, and every one of those recorded a patch and
 * returned — so nineteen calls that set a field to `undefined` were exercised by
 * a green suite while the real store rejects them outright ("use null to clear a
 * nullable field"). A double that accepts what production refuses is not a
 * shortcut, it is a suite asserting the wrong system.
 *
 * What it models:
 *
 * - **`where`** on the per-table `findMany` facades, by equality (`null` matches an
 *   unset column, like SQL `IS NULL`), plus the `{ lt }` / `{ gt }` / `{ ne }`
 *   operators the filtered reads use.
 * - **Table pinning** on the per-table facades: `get` answers null for an id of
 *   another table, and `patch`/`delete` refuse one, as the real facade does.
 * - **The explicit-`undefined` refusal** on `patch`, with the store's own message.
 * - **The rate-limit store**, because most mutations here carry
 *   `.use(rateLimit(...))` and `.handler` runs the middleware chain — a ctx
 *   without it fails with "rate limiter unavailable" before reaching the code
 *   under test.
 *
 * `ops` records every write in order, which is what lets a test assert ordering
 * (`usage.rollup`'s delete-before-patch is a correctness property, not a detail).
 * Note the limiter writes a `rateLimits` row of its own, so a test looking for a
 * mutation's audit entry should select it by table rather than taking the first
 * insert.
 */

type Row = Record<string, unknown>;

/** One recorded write. */
type Op = { id: string; kind: "delete" } | { id: string; kind: "patch"; patch: Row } | { document: Row; kind: "insert"; table: string };

interface FakeCtx {
    ctx: MutationCtx;
    ops: Op[];
}

/** The store's guard, restated so the double refuses exactly what production refuses. */
const assertNoExplicitUndefined = (patch: Row): void => {
    for (const field of Object.keys(patch)) {
        if (patch[field] === undefined) {
            throw new Error(`Cannot patch field '${field}' to undefined — use null to clear a nullable field, or omit the key to leave it unchanged.`);
        }
    }
};

/** Whether a `where` value is an `{ lt }` / `{ gt }` operator rather than an equality literal. */
const isRange = (value: unknown): value is { gt?: number; lt?: number } => typeof value === "object" && value !== null && ("lt" in value || "gt" in value);

const inRange = (actual: unknown, range: { gt?: number; lt?: number }): boolean =>
    typeof actual === "number" && (range.lt === undefined || actual < range.lt) && (range.gt === undefined || actual > range.gt);

const isNot = (value: unknown): value is { ne: unknown } => typeof value === "object" && value !== null && "ne" in value;

const matchesField = (actual: unknown, expected: unknown): boolean => {
    if (isRange(expected)) {
        return inRange(actual, expected);
    }

    if (isNot(expected)) {
        return actual !== expected.ne;
    }

    return expected === null ? actual == null : actual === expected;
};

const matches = (row: Row, where: Row): boolean => Object.entries(where).every(([field, value]) => matchesField(row[field], value));

/** The store's `orderBy`: each key in turn, rows missing it sorting first. */
const compareBy = (a: Row, b: Row, orderBy: ReadonlyArray<Record<string, "asc" | "desc">>): number => {
    for (const [field, direction] of orderBy.flatMap((entry) => Object.entries(entry))) {
        const left = a[field] as number | string | undefined;
        const right = b[field] as number | string | undefined;

        if (left !== right) {
            const ascending = left !== undefined && (right === undefined || left > right) ? 1 : -1;

            return direction === "asc" ? ascending : -ascending;
        }
    }

    return 0;
};

/** Tables the account erasure, export and plan lookups read; a test that does not seed one sees it empty. */
const EMPTY_UNLESS_SEEDED = [
    "anomalySilences",
    "boxEnrolments",
    "catalogInstalls",
    "cloudflareAccounts",
    "deployments",
    "halts",
    "invitations",
    "payment_subscriptions",
    "usageReceipts",
];

/**
 * Build the double.
 *
 * `tables` maps table name → rows. `userId` is the signed-in caller, or `null`
 * for an anonymous one; supply a `members` row to satisfy `assertMember`.
 */
const makeCtx = (tables: Record<string, Row[]>, options: { now?: number; pageSize?: number; userId?: null | string } = {}): FakeCtx => {
    const ops: Op[] = [];
    const userId = options.userId === undefined ? "usr_1" : options.userId;

    // Pinned to the table, like the real facade: an id of another table answers
    // null, and a write to one refuses the way the store does.
    const pinned = (table: string, id: string): Row | null => (tables[table] ?? []).find((row) => row["_id"] === id) ?? null;
    const assertPinned = (table: string, id: string): void => {
        if (pinned(table, id) === null) {
            throw new Error(`no ${table} row ${id}`);
        }
    };

    const facade = (table: string) => {
        return {
            delete: (id: string) => {
                assertPinned(table, id);
                ops.push({ id, kind: "delete" });

                return Promise.resolve();
            },
            // Ordered and limited like the store. Without `pageSize` every match fits one page, which
            // `isDone` reports so a draining reader (`collectAll`) stops after it.
            findMany: (args?: { cursor?: null | string; limit?: number; orderBy?: ReadonlyArray<Record<string, "asc" | "desc">>; where?: Row }) => {
                const ordered = (tables[table] ?? []).filter((row) => matches(row, args?.where ?? {})).toSorted((a, b) => compareBy(a, b, args?.orderBy ?? []));
                const start = Number(args?.cursor ?? 0);
                const size = Math.min(args?.limit ?? Number.POSITIVE_INFINITY, options.pageSize ?? Number.POSITIVE_INFINITY);
                const end = start + size;

                return Promise.resolve(
                    end >= ordered.length
                        ? { continueCursor: null, isDone: true, page: ordered.slice(start) }
                        : { continueCursor: String(end), isDone: false, page: ordered.slice(start, end) },
                );
            },
            // Pinned to the table, like the real facade: an id of another table answers null.
            get: (id: string) => Promise.resolve(pinned(table, id)),
            patch: (id: string, patch: Row) => {
                assertPinned(table, id);
                assertNoExplicitUndefined(patch);
                ops.push({ id, kind: "patch", patch });

                return Promise.resolve();
            },
        };
    };

    // Most mutations carry a rate-limit middleware; an empty bucket always allows,
    // which is the first-request path and keeps the limiter out of the assertion.
    const emptyQuery: { first: () => Promise<null>; withIndex: () => typeof emptyQuery } = { first: () => Promise.resolve(null), withIndex: () => emptyQuery };

    // Table first, like the real `ctx.db`: the by-id calls name their table.
    const database: Record<string, unknown> = {
        delete: (_table: string, id: string) => {
            ops.push({ id, kind: "delete" });

            return Promise.resolve();
        },
        findFirst: () => Promise.resolve(null),
        // The compare-and-set applies to the seeded row, unlike `patch`: a caller decides on what it
        // claimed, so a second `patchIf` must see the first one's write.
        patchIf: (table: string, id: string, args: { patch: Row; where: Row }) => {
            const row = pinned(table, id);

            if (row === null || !matches(row, args.where)) {
                return Promise.resolve({ applied: false, doc: row });
            }

            assertNoExplicitUndefined(args.patch);
            Object.assign(row, args.patch);
            ops.push({ id, kind: "patch", patch: args.patch });

            return Promise.resolve({ applied: true, doc: row });
        },
        get: (table: string, id: string) => Promise.resolve(pinned(table, id)),
        insert: (table: string, document: Row) => {
            ops.push({ document, kind: "insert", table });

            return Promise.resolve(`${table}_new`);
        },
        patch: (_table: string, id: string, patch: Row) => {
            assertNoExplicitUndefined(patch);
            ops.push({ id, kind: "patch", patch });

            return Promise.resolve();
        },
        query: () => emptyQuery,
    };

    // Every table the erasure and export read exists, empty when a test does not seed it:
    // the real database always has them, so a fake that omits one is not a faithful double.
    for (const table of new Set([...Object.keys(tables), ...EMPTY_UNLESS_SEEDED])) {
        database[table] = facade(table);
    }

    const ctx = {
        auth: { getIdentity: () => Promise.resolve(userId === null ? null : { subject: userId }), userId },
        db: database,
        log: { error: () => undefined, info: () => undefined },
        now: options.now ?? 1_700_000_000_000,
        runMutation: () => Promise.resolve(undefined),
        runQuery: () => Promise.resolve(undefined),
        scheduler: {},
        storage: {},
        vectors: {},
    } as unknown as MutationCtx;

    return { ctx, ops };
};

/** An owner membership row, which is what `assertMember` looks for. */
const owner = (organizationId: string, userId = "usr_1"): Row => {
    return { _id: `mem_${userId}`, organizationId, role: "owner", userId };
};

export type { FakeCtx, Op, Row };
export { makeCtx, matches, owner };
