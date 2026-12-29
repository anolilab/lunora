import type { ControlPlaneStore } from "../../src/d1-store";

/**
 * A {@link ControlPlaneStore} double that behaves like the real store: it honours `where`
 * (equality plus `lt`/`lte`/`gt`/`gte`), `orderBy`, and `limit`/`cursor` paging capped at
 * the real page size. Methods stay overridable for suites that assert on call arguments.
 */

/**
 * The real store refuses a patch that sets a key to `undefined` ("use null to clear a
 * nullable field"), so the doubles must too, or a live 500 passes the suite.
 */
const assertNoExplicitUndefined = (patch: Record<string, unknown>): void => {
    for (const field of Object.keys(patch)) {
        if (patch[field] === undefined) {
            throw new Error(`Cannot patch field '${field}' to undefined — use null to clear a nullable field, or omit the key to leave it unchanged.`);
        }
    }
};

/** The real store's page cap. A drain bug only reproduces if the fake enforces it. */
const FAKE_PAGE_SIZE = 1000;

type Row = Record<string, unknown>;

type Comparison = { gt?: unknown; gte?: unknown; lt?: unknown; lte?: unknown };

/** Whether a `where` value is an operator object rather than an equality literal. */
const isComparison = (value: unknown): value is Comparison =>
    typeof value === "object" && value !== null && !Array.isArray(value) && ["gt", "gte", "lt", "lte"].some((key) => key in value);

/** Apply one `where` entry to a row. */
const matchesEntry = (actual: unknown, expected: unknown): boolean => {
    if (!isComparison(expected)) {
        return actual === expected;
    }

    const value = actual as number;

    return (
        (expected.lt === undefined || value < (expected.lt as number)) &&
        (expected.lte === undefined || value <= (expected.lte as number)) &&
        (expected.gt === undefined || value > (expected.gt as number)) &&
        (expected.gte === undefined || value >= (expected.gte as number))
    );
};

const matches = (row: Row, where: Row): boolean => Object.entries(where).every(([field, expected]) => matchesEntry(row[field], expected));

/** Sort by the first `orderBy` key, which is what every caller here specifies. */
const ordered = (rows: Row[], orderBy: Record<string, "asc" | "desc">[] | undefined): Row[] => {
    const first = orderBy?.[0];

    if (!first) {
        return rows;
    }

    const entry = Object.entries(first)[0];

    if (!entry) {
        return rows;
    }

    const [field, direction] = entry;
    const sign = direction === "desc" ? -1 : 1;

    return rows.toSorted((a, b) => {
        const left = a[field] as number | string;
        const right = b[field] as number | string;

        if (left === right) {
            return 0;
        }

        return left < right ? -sign : sign;
    });
};

/**
 * Build the double. `pages` maps table name → its rows; `spies` replaces whole
 * methods for suites that assert on how they were called.
 */
const fakeControlPlaneDb = (
    pages: Record<string, unknown[]>,
    spies: Partial<ControlPlaneStore> = {},
    options: { pageSize?: number } = {},
): ControlPlaneStore => {
    const pageSize = options.pageSize ?? FAKE_PAGE_SIZE;

    return {
        delete: () => Promise.resolve(undefined),
        get: (table, id) => Promise.resolve(((pages[table] ?? []) as Row[]).find((row) => row["_id"] === id) ?? null),
        findMany: (table, args) => {
            const all = ordered((pages[table] ?? []) as Row[], args?.orderBy);
            const filtered = args?.where ? all.filter((row) => matches(row, args.where as Row)) : all;

            // Keyset pagination by offset: the cursor is the index to resume from,
            // which is enough to model "one page at a time" faithfully without
            // reimplementing the real store's cursor encoding.
            const start = args?.cursor === null || args?.cursor === undefined ? 0 : Number(args.cursor);
            const size = Math.min(args?.limit ?? pageSize, pageSize);
            const page = filtered.slice(start, start + size);
            const next = start + page.length;
            const isDone = next >= filtered.length;

            return Promise.resolve({ continueCursor: isDone ? null : String(next), isDone, page });
        },
        insert: () => Promise.resolve("row_id"),
        patch: (_table, _id, patch) => {
            assertNoExplicitUndefined(patch);

            return Promise.resolve(undefined);
        },
        patchIf: (_table, _id, args) => {
            assertNoExplicitUndefined(args.patch);

            return Promise.resolve({ applied: true });
        },
        ...spies,
    };
};

export { assertNoExplicitUndefined, FAKE_PAGE_SIZE, fakeControlPlaneDb };
