import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { beforeEach, describe, expect, it } from "vitest";

import type { FacadeWriterLike } from "../src/facade";
import { createInProcessRuntime, resolveInProcessIdentity } from "../src/in-process";
import type { MaskOptions, MaskPolicies, Middleware } from "../src/index";
import { definePolicy, indexFieldsFromSchema, initLunora, mask, rls } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";

/**
 * A masked column's raw value must not leave through a page cursor, a rank key, or a cursor forged to seek by it.
 *
 * Over the real shard engine on `node:sqlite`: a keyset cursor is the base64 JSON of the last row's sort-key values,
 * so a read ordered by an index over a masked column returned that value in `continueCursor` / `splitCursor` while
 * every row cell was nulled, and `rankPageRows` returned it in `key.sortValues`. A cursor built from a guess also
 * seeks by the hidden value, so rewriting the output cannot close it: the read is refused instead.
 *
 * The engine's writer publishes the index→fields map it derives from its schema, so none of these tests pass
 * `indexFields`; `MaskOptions.indexFields` is an override, exercised below, and a writer with no map is the
 * fail-closed case.
 */
const schema = defineSchema({
    notes: defineTable({ title: v.string() }).index("by_title", ["title"]),
    users: defineTable({ dept: v.string(), name: v.string(), ssn: v.string() })
        .index("by_dept_ssn", ["dept", "ssn"])
        .index("by_name", ["name"])
        .index("by_ssn", ["ssn"])
        .rankIndex("by_ssn_rank", { sortBy: [{ direction: "asc", field: "ssn" }] })
        .rankIndex("by_name_rank", { sortBy: [{ direction: "asc", field: "name" }] })
        .rankIndex("vip_by_name_rank", { sortBy: [{ direction: "asc", field: "name" }], where: { ssn: "111-11-1111" } }),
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

    describe("without indexFields the writer's derived map refuses every index over a masked column", () => {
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

        it("a rank index whose static where filters on the masked column, because membership answers the filter", async () => {
            expect.assertions(1);

            await expect(asQuery(undefined, async (db) => db.rankPage("users", "vip_by_name_rank", { take: 2 }))).rejects.toThrow(
                'would order rows by masked column "ssn"',
            );
        });

        it("a rank index over an unmasked column and no filter on a masked one pages", async () => {
            expect.assertions(1);

            const page = (await asQuery(undefined, async (db) => db.rankPage("users", "by_name_rank", { take: 2 }))) as Page;

            expect(page.page.map((row) => row["ssn"])).toStrictEqual([null, null]);
        });

        it("names the masked column the index would order by", async () => {
            expect.assertions(1);

            await expect(asQuery(undefined, async (db) => db.query("users").withIndex("by_dept_ssn").paginate({ numItems: 2 }))).rejects.toThrow(
                'would order rows by masked column "ssn"',
            );
        });
    });

    describe("without indexFields an index over unmasked columns is derived harmless", () => {
        it("pages an unmasked index to the end, and no cursor carries a raw value", async () => {
            expect.assertions(4);

            const first = await asQuery(undefined, async (db) => db.query("users").withIndex("by_name").paginate({ numItems: 2 }));
            const second = await asQuery(undefined, async (db) =>
                db.query("users").withIndex("by_name").paginate({ cursor: first.continueCursor, numItems: 2 }),
            );

            expect(first.page.map((row) => row["ssn"])).toStrictEqual([null, null]);
            expect(second.page.map((row) => row["name"])).toStrictEqual(["user-2", "user-3"]);
            expect(second.isDone).toBe(true);
            expect(leakedFrom(first)).toStrictEqual([]);
        });

        it("an index range over an unmasked column pages without indexFields", async () => {
            expect.assertions(1);

            const page = await asQuery(undefined, async (db) =>
                db
                    .query("users")
                    .withIndex("by_name", (q) => q.eq("name", "user-1"))
                    .paginate({ numItems: 2 }),
            );

            expect(page.page.map((row) => row["name"])).toStrictEqual(["user-1"]);
        });

        it("still derives the map when an rls() and a second mask() sit around it", async () => {
            expect.assertions(3);

            const open = definePolicy({
                on: "read",
                table: "users",
                when: () => {
                    return {};
                },
            });
            const stacked = async (second: MaskPolicies<any>, body: (db: Db) => Promise<Page>): Promise<Page> =>
                lunora.query
                    .use(rls([open] as never))
                    .use(maskForTest({ users: { ssn: "redact" } }))
                    .use(maskForTest(second))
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

            await expect(
                stacked({ notes: { title: "redact" } }, async (db) => db.query("users").withIndex("by_ssn").paginate({ numItems: 2 })),
            ).rejects.toThrow('would order rows by masked column "ssn"');
            await expect(
                stacked({ users: { name: "redact" } }, async (db) => db.query("users").withIndex("by_name").paginate({ numItems: 2 })),
            ).rejects.toThrow('would order rows by masked column "name"');

            const page = await stacked({ notes: { title: "redact" } }, async (db) => db.query("users").withIndex("by_name").paginate({ numItems: 2 }));

            expect(leakedFrom(page)).toStrictEqual([]);
        });
    });

    describe("a .global() table is checked against the same derived map", () => {
        const globalSchema = defineSchema({
            profiles: defineTable({ name: v.string(), ssn: v.string() }).index("by_name", ["name"]).index("by_ssn", ["ssn"]).global(),
        });

        /** The D1 side: only `query()` is reached, and it hands back the unmasked row a real D1 reader would. */
        const globalReader = {
            order: () => globalReader,
            paginate: async () => {
                return { continueCursor: null, isDone: true, page: [{ _id: "p1", name: "ada", ssn: "111-11-1111" }] };
            },
            withIndex: () => globalReader,
        };

        const asGlobalQuery = async <Result>(body: (db: Db) => Promise<Result>): Promise<Result> => {
            const sql = nodeSqlExec();

            runShardMigrations(sql, globalSchema as never);

            const writer = createShardCtxDb({ globalDb: { writerFor: () => ({ query: () => globalReader }) as never }, schema: globalSchema as never, sql });

            return lunora.query
                .use(maskForTest({ profiles: { ssn: "redact" } }))
                .query(async ({ ctx }) => body(ctx.db as unknown as Db))
                .handler(
                    {
                        auth: {
                            getIdentity: async () => {
                                return { roles: [], userId: "u1" };
                            },
                            userId: "u1",
                        },
                        db: writer,
                    },
                    {},
                );
        };

        it("refuses an index over the masked column, naming it", async () => {
            expect.assertions(1);

            await expect(asGlobalQuery(async (db) => db.query("profiles").withIndex("by_ssn").paginate({ numItems: 2 }))).rejects.toThrow(
                'would order rows by masked column "ssn"',
            );
        });

        it("reads an index over unmasked columns and masks the row", async () => {
            expect.assertions(1);

            const page = await asGlobalQuery(async (db) => db.query("profiles").withIndex("by_name").paginate({ numItems: 2 }));

            expect(page.page).toStrictEqual([{ _id: "p1", name: "ada", ssn: null }]);
        });
    });

    describe("a writer that publishes no index map still fails closed", () => {
        /** `raw` with its derived map hidden, as a writer built without a schema in hand would be. */
        const withoutMap = (): FacadeWriterLike =>
            new Proxy(raw, {
                get: (target, property, receiver) => (property === "indexFields" ? undefined : Reflect.get(target, property, receiver)),
                getOwnPropertyDescriptor: (target, property) => (property === "indexFields" ? undefined : Reflect.getOwnPropertyDescriptor(target, property)),
                has: (target, property) => property !== "indexFields" && Reflect.has(target, property),
                ownKeys: (target) => Reflect.ownKeys(target).filter((key) => key !== "indexFields"),
            });

        const asQueryWithoutMap = async <Result>(body: (db: Db) => Promise<Result>): Promise<Result> =>
            lunora.query
                .use(maskForTest({ users: { ssn: "redact" } }))
                .query(async ({ ctx }) => body(ctx.db as unknown as Db))
                .handler(
                    {
                        auth: {
                            getIdentity: async () => {
                                return { roles: [], userId: "u1" };
                            },
                            userId: "u1",
                        },
                        db: withoutMap(),
                    } satisfies TestContext,
                    {},
                );

        it("an index over the masked column", async () => {
            expect.assertions(1);

            await expect(asQueryWithoutMap(async (db) => db.query("users").withIndex("by_ssn").paginate({ numItems: 2 }))).rejects.toMatchObject(refused);
        });

        it("an index on an unmasked column too, because the guard cannot tell without a map", async () => {
            expect.assertions(1);

            await expect(asQueryWithoutMap(async (db) => db.query("users").withIndex("by_name").paginate({ numItems: 2 }))).rejects.toMatchObject(refused);
        });

        it("rankPageRows, whose sort keys are the raw values", async () => {
            expect.assertions(1);

            await expect(asQueryWithoutMap(async (db) => db.rankPageRows("users", "by_ssn_rank", { take: 2 }))).rejects.toMatchObject(refused);
        });

        it("the refusal tells the developer how to supply a map", async () => {
            expect.assertions(1);

            await expect(asQueryWithoutMap(async (db) => db.query("users").withIndex("by_name").paginate({ numItems: 2 }))).rejects.toThrow(
                "indexFieldsFromSchema(schema)",
            );
        });

        it("an explicit indexFields supplies the map the writer lacks", async () => {
            expect.assertions(1);

            const page = await lunora.query
                .use(maskForTest({ users: { ssn: "redact" } }, withIndexFields))
                .query(async ({ ctx }) => (ctx.db as unknown as Db).query("users").withIndex("by_name").paginate({ numItems: 2 }))
                .handler(
                    {
                        auth: {
                            getIdentity: async () => {
                                return { roles: [], userId: "u1" };
                            },
                            userId: "u1",
                        },
                        db: withoutMap(),
                    } satisfies TestContext,
                    {},
                );

            expect(leakedFrom(page)).toStrictEqual([]);
        });
    });

    describe("an explicit indexFields overrides the writer's map", () => {
        it("refuses an index the supplied map does not list, because the map cannot clear it", async () => {
            expect.assertions(1);

            await expect(
                asQuery({ indexFields: { users: { index: { by_name: ["name"] } } } }, async (db) =>
                    db.query("users").withIndex("by_ssn").paginate({ numItems: 2 }),
                ),
            ).rejects.toMatchObject(refused);
        });

        it("cannot clear an index over a masked column by listing it under other fields", async () => {
            expect.assertions(2);

            const stale = { indexFields: { users: { index: { by_ssn: ["name"] } } } };
            const real = await (raw as unknown as Db).query("users").withIndex("by_ssn").paginate({ numItems: 1 });
            const [, ...rest] = decodeCursorValues(real.continueCursor as string);

            await expect(asQuery(stale, async (db) => db.query("users").withIndex("by_ssn").paginate({ numItems: 2 }))).rejects.toMatchObject(refused);
            await expect(
                asQuery(stale, async (db) =>
                    db
                        .query("users")
                        .withIndex("by_ssn")
                        .paginate({ cursor: encodeForgedCursor(["222-22-2222", ...rest]), numItems: 4 }),
                ),
            ).rejects.toMatchObject(refused);
        });

        it("names the stale map, not a missing option, when a supplied map lacks the index", async () => {
            expect.assertions(1);

            await expect(
                asQuery({ indexFields: { users: { index: { by_name: ["name"] } } } }, async (db) =>
                    db.query("users").withIndex("by_ssn").paginate({ numItems: 2 }),
                ),
            ).rejects.toThrow("the index map has no index of that name");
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
        it("the default creation-order read pages", async () => {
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
