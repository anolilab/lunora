import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { beforeEach, describe, expect, it } from "vitest";

import type { FacadeWriterLike } from "../src/facade";
import { createInProcessRuntime, resolveInProcessIdentity } from "../src/in-process";
import type { MaskOptions, MaskPolicies, Middleware } from "../src/index";
import { indexFieldsFromSchema, initLunora, mask } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";

/**
 * A masked column's raw value must not leave through a page cursor, a rank key, or a cursor forged to seek by it.
 *
 * Over the real shard engine on `node:sqlite`: a keyset cursor is the base64 JSON of the last row's sort-key values,
 * so a read ordered by an index over a masked column returned that value in `continueCursor` / `splitCursor` while
 * every row cell was nulled, and `rankPageRows` returned it in `key.sortValues`. A cursor built from a guess also
 * seeks by the hidden value, so rewriting the output cannot close it: the read is refused instead.
 */
const schema = defineSchema({
    notes: defineTable({ title: v.string() }).index("by_title", ["title"]),
    users: defineTable({ dept: v.string(), name: v.string(), ssn: v.string() })
        .index("by_dept_ssn", ["dept", "ssn"])
        .index("by_name", ["name"])
        .index("by_ssn", ["ssn"])
        .rankIndex("by_ssn_rank", { sortBy: [{ direction: "asc", field: "ssn" }] }),
});

interface Page {
    continueCursor: null | string;
    isDone: boolean;
    page: Record<string, unknown>[];
    splitCursor?: null | string;
}

interface TestContext {
    auth: { getIdentity: () => Promise<Record<string, unknown>>; userId: string };
    db: FacadeWriterLike;
}

interface Reader {
    order: (direction: "asc" | "desc") => Reader;
    paginate: (options: { cursor?: null | string; endCursor?: null | string; numItems: number }) => Promise<Page>;
    withIndex: (name: string, range?: (q: { eq: (field: string, value: unknown) => unknown }) => unknown) => Reader;
}

interface RankDb {
    rankPage: (table: string, index: string, options?: unknown) => Promise<Page>;
    rankPageRows: (
        table: string,
        index: string,
        options?: unknown,
    ) => Promise<{ rows: ReadonlyArray<{ doc: Record<string, unknown>; key: { partitionKey: string; rowId: string; sortValues: ReadonlyArray<unknown> } }> }>;
}

type Db = Omit<FacadeWriterLike, "findMany" | "query"> &
    RankDb & { findMany: (table: string, args?: unknown) => Promise<Page>; query: (table: string) => Reader };

const lunora = initLunora.dataModel<Record<string, never>>().create();

const maskForTest = (policies: MaskPolicies<any>, options?: MaskOptions<any>): Middleware<any, any> =>
    (mask as unknown as (p: MaskPolicies<any>, o?: MaskOptions<any>) => Middleware<any, any>)(policies, options);

const nodeSqlExec = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
};

/** The sort-key values a cursor carries, as a client could read them with nothing but base64. */
const decodeCursorValues = (cursor: string): unknown[] => JSON.parse(Buffer.from(cursor.slice(2), "base64").toString("utf8")) as unknown[];

const encodeForgedCursor = (values: unknown[]): string => `~4${Buffer.from(JSON.stringify(values), "utf8").toString("base64")}`;

const SSNS = ["111-11-1111", "222-22-2222", "333-33-3333", "444-44-4444"];

const withIndexFields = { indexFields: indexFieldsFromSchema(schema) };

let raw: FacadeWriterLike;

const insert = async (table: string, document: Record<string, unknown>): Promise<string> =>
    (raw as unknown as { insert: (name: string, row: Record<string, unknown>) => Promise<string> }).insert(table, document);

/** Run `body` as a query behind `mask({ users: { ssn } })`, with `ctx.db` bound over the engine writer. */
const asQuery = async <Result>(
    options: MaskOptions<any> | undefined,
    body: (db: Db) => Promise<Result>,
    strategy: MaskPolicies<any>[string][string] = "redact",
): Promise<Result> =>
    lunora.query
        .use(maskForTest({ users: { ssn: strategy } }, options))
        .query(async ({ ctx }) => body(ctx.db as unknown as Db))
        .handler(
            {
                auth: {
                    getIdentity: async () => {
                        return { roles: [], userId: "u1" };
                    },
                    userId: "u1",
                },
                db: raw,
            } satisfies TestContext,
            {},
        );

/** Every raw SSN a page's cursors give away. */
const leakedFrom = (page: Page): string[] =>
    [page.continueCursor, page.splitCursor]
        .flatMap((cursor) => (typeof cursor === "string" ? decodeCursorValues(cursor) : []))
        .map(String)
        .filter((value) => SSNS.includes(value));

const refused = { code: "MASK_UNSUPPORTED" };

describe("mask — a masked column's raw value cannot leave through a cursor or a rank key", () => {
    beforeEach(async () => {
        const runtime = createInProcessRuntime(schema, { sql: nodeSqlExec() });

        raw = runtime.createWriters(resolveInProcessIdentity(null)).rawDatabase as unknown as FacadeWriterLike;

        await Promise.all([
            ...SSNS.map(async (ssn, index) => insert("users", { dept: "eng", name: `user-${String(index)}`, ssn })),
            insert("notes", { title: "alpha" }),
        ]);
    });

    describe("without indexFields every index read of a masked table is refused", () => {
        it("a bare index over the masked column", async () => {
            expect.assertions(1);

            await expect(asQuery(undefined, async (db) => db.query("users").withIndex("by_ssn").paginate({ numItems: 2 }))).rejects.toMatchObject(refused);
        });

        it("a descending read over the masked index", async () => {
            expect.assertions(1);

            await expect(asQuery(undefined, async (db) => db.query("users").withIndex("by_ssn").order("desc").paginate({ numItems: 2 }))).rejects.toMatchObject(
                refused,
            );
        });

        it("a compound index whose unpinned suffix is masked", async () => {
            expect.assertions(1);

            await expect(
                asQuery(undefined, async (db) =>
                    db
                        .query("users")
                        .withIndex("by_dept_ssn", (q) => q.eq("dept", "eng"))
                        .paginate({ numItems: 2 }),
                ),
            ).rejects.toMatchObject(refused);
        });

        it.each([
            ["hash", "hash" as const],
            ["custom", () => "***"],
        ])("under a %s strategy", async (_label, strategy) => {
            expect.assertions(1);

            await expect(asQuery(undefined, async (db) => db.query("users").withIndex("by_ssn").paginate({ numItems: 2 }), strategy)).rejects.toMatchObject(
                refused,
            );
        });

        it("the split cursor of a reactive page", async () => {
            expect.assertions(1);

            const end = await (raw as unknown as Db).query("users").withIndex("by_ssn").paginate({ numItems: 3 });

            await expect(
                asQuery(undefined, async (db) => db.query("users").withIndex("by_ssn").paginate({ endCursor: end.continueCursor, numItems: 4 })),
            ).rejects.toMatchObject(refused);
        });

        it("a cursor forged from a guess, which would otherwise seek by the hidden value", async () => {
            expect.assertions(1);

            const real = await (raw as unknown as Db).query("users").withIndex("by_ssn").paginate({ numItems: 1 });
            const [, ...rest] = decodeCursorValues(real.continueCursor as string);

            await expect(
                asQuery(undefined, async (db) =>
                    db
                        .query("users")
                        .withIndex("by_ssn")
                        .paginate({ cursor: encodeForgedCursor(["222-22-2222", ...rest]), numItems: 4 }),
                ),
            ).rejects.toMatchObject(refused);
        });

        it("rankPage over a rank index on the masked column", async () => {
            expect.assertions(1);

            await expect(asQuery(undefined, async (db) => db.rankPage("users", "by_ssn_rank", { take: 2 }))).rejects.toMatchObject(refused);
        });

        it("rankPageRows, whose sort keys are the raw values", async () => {
            expect.assertions(1);

            await expect(asQuery(undefined, async (db) => db.rankPageRows("users", "by_ssn_rank", { take: 2 }))).rejects.toMatchObject(refused);
        });

        it("an index on an unmasked column too, because the guard cannot tell without the map", async () => {
            expect.assertions(1);

            await expect(asQuery(undefined, async (db) => db.query("users").withIndex("by_name").paginate({ numItems: 2 }))).rejects.toMatchObject(refused);
        });

        it("the refusal tells the developer how to fix it", async () => {
            expect.assertions(1);

            await expect(asQuery(undefined, async (db) => db.query("users").withIndex("by_name").paginate({ numItems: 2 }))).rejects.toThrow(
                "indexFieldsFromSchema(schema)",
            );
        });
    });

    describe("with indexFields", () => {
        it("refuses an index the supplied map does not list, because the map cannot clear it", async () => {
            expect.assertions(1);

            await expect(
                asQuery({ indexFields: { users: { index: { by_name: ["name"] } } } }, async (db) =>
                    db.query("users").withIndex("by_ssn").paginate({ numItems: 2 }),
                ),
            ).rejects.toMatchObject(refused);
        });

        it("names the stale map, not a missing option, when a supplied map lacks the index", async () => {
            expect.assertions(1);

            await expect(
                asQuery({ indexFields: { users: { index: { by_name: ["name"] } } } }, async (db) =>
                    db.query("users").withIndex("by_ssn").paginate({ numItems: 2 }),
                ),
            ).rejects.toThrow("indexFields map has no entry");
        });

        it("reads a table whose policy entry masks no column", async () => {
            expect.assertions(1);

            const page = await lunora.query
                .use(maskForTest({ users: {} }))
                .query(async ({ ctx }) => (ctx.db as unknown as Db).query("users").withIndex("by_ssn").paginate({ numItems: 2 }))
                .handler(
                    {
                        auth: {
                            getIdentity: async () => {
                                return { roles: [], userId: "u1" };
                            },
                            userId: "u1",
                        },
                        db: raw,
                    } satisfies TestContext,
                    {},
                );

            expect(page.page.map((row) => row["ssn"])).toStrictEqual(SSNS.slice(0, 2));
        });

        it("refuses a table the supplied map does not list at all", async () => {
            expect.assertions(1);

            await expect(
                asQuery({ indexFields: { notes: { index: { by_title: ["title"] } } } }, async (db) =>
                    db.query("users").withIndex("by_ssn").paginate({ numItems: 2 }),
                ),
            ).rejects.toMatchObject(refused);
        });

        it.each([
            ["a bare index over the masked column", async (db: Db) => db.query("users").withIndex("by_ssn").paginate({ numItems: 2 })],
            [
                "a masked suffix",
                async (db: Db) =>
                    db
                        .query("users")
                        .withIndex("by_dept_ssn", (q) => q.eq("dept", "eng"))
                        .paginate({ numItems: 2 }),
            ],
            ["rankPage", async (db: Db) => db.rankPage("users", "by_ssn_rank", { take: 2 })],
            ["rankPageRows", async (db: Db) => db.rankPageRows("users", "by_ssn_rank", { take: 2 })],
        ])("still refuses %s", async (_label, read) => {
            expect.assertions(1);

            await expect(asQuery(withIndexFields, read)).rejects.toMatchObject(refused);
        });

        it("pages an unmasked index to the end, and no cursor carries a raw value", async () => {
            expect.assertions(4);

            const first = await asQuery(withIndexFields, async (db) => db.query("users").withIndex("by_name").paginate({ numItems: 2 }));
            const second = await asQuery(withIndexFields, async (db) =>
                db.query("users").withIndex("by_name").paginate({ cursor: first.continueCursor, numItems: 2 }),
            );

            expect(first.page.map((row) => row["ssn"])).toStrictEqual([null, null]);
            expect(second.page.map((row) => row["name"])).toStrictEqual(["user-2", "user-3"]);
            expect(second.isDone).toBe(true);
            expect(leakedFrom(first)).toStrictEqual([]);
        });
    });

    describe("reads that never touched the masked column are unaffected", () => {
        it("the default creation-order read pages without indexFields", async () => {
            expect.assertions(2);

            const page = await asQuery(undefined, async (db) => db.query("users").paginate({ numItems: 2 }));

            expect(page.continueCursor).toBeTypeOf("string");
            expect(leakedFrom(page)).toStrictEqual([]);
        });

        it("an unmasked orderBy on findMany pages without indexFields", async () => {
            expect.assertions(2);

            const first = await asQuery(undefined, async (db) => db.findMany("users", { limit: 2, orderBy: [{ name: "asc" }] }));
            const second = await asQuery(undefined, async (db) => db.findMany("users", { cursor: first.continueCursor, limit: 2, orderBy: [{ name: "asc" }] }));

            expect(second.page.map((row) => row["name"])).toStrictEqual(["user-2", "user-3"]);
            expect(leakedFrom(first)).toStrictEqual([]);
        });

        it("a table with no mask policy reads through its index without indexFields", async () => {
            expect.assertions(1);

            const page = await asQuery(undefined, async (db) => db.query("notes").withIndex("by_title").paginate({ numItems: 2 }));

            expect(page.page.map((row) => row["title"])).toStrictEqual(["alpha"]);
        });
    });
});
