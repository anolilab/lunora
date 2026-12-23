/**
 * `ctx.vectors` beside a guarded `ctx.db`: the write sync mirrors every row of a vectorized table (id + declared
 * metadata columns) into the vector index, so a search must be held to what `rls()`, `mask()` and the
 * `.rls("required")` guard let the procedure see through `ctx.db`.
 *
 * The Vectorize index is an in-memory fake (cosine over a toy embedding); the shard store is the real engine
 * (node:sqlite), and the sync hook, context adapter, guard, rls() and mask() are the real ones.
 */
import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, guardVectors, guardWriter, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import { createContextVectors, createRowVectors, createVectorSyncHook } from "../../bindings/src/vectors/context";
import createVectors from "../../bindings/src/vectors/create-vectors";
import type { Middleware, Policy } from "../src/index";
import { definePolicy, initLunora, mask, rls } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";

interface TestContext {
    auth: { getIdentity: () => Promise<Record<string, unknown>>; userId: string };
    db: any;
    vectors: any;
}

const lunora = initLunora.dataModel<Record<string, never>>().create();

const rlsForTest = (policies: ReadonlyArray<Policy<TestContext>>): Middleware<any, any> =>
    (rls as unknown as (p: ReadonlyArray<Policy<TestContext>>) => Middleware<any, any>)(policies);

const nodeSqlExec = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
};

/** A toy embedding: letter counts of a, e, s. */
const embed = (input: string): number[] => {
    const lower = input.toLowerCase();

    return [[...lower.matchAll(/a/gu)].length + 1, [...lower.matchAll(/e/gu)].length + 1, [...lower.matchAll(/s/gu)].length + 1];
};

/** A minimal in-memory Vectorize index. */
const fakeIndex = () => {
    const store = new Map<string, { id: string; metadata?: Record<string, unknown>; namespace?: string; values: number[] }>();
    const cosine = (a: number[], b: number[]): number => {
        const dot = a.reduce((sum, value, index) => sum + value * (b[index] ?? 0), 0);
        const norm = (x: number[]) => Math.sqrt(x.reduce((sum, value) => sum + value * value, 0));

        return dot / (norm(a) * norm(b));
    };
    const upsert = async (vectors: ReadonlyArray<{ id: string; metadata?: Record<string, unknown>; namespace?: string; values: ReadonlyArray<number> }>) => {
        for (const vector of vectors) {
            store.set(vector.id, { ...vector, values: [...vector.values] });
        }

        return { mutationId: "m" };
    };

    return {
        deleteByIds: async (ids: ReadonlyArray<string>) => {
            for (const id of ids) {
                store.delete(id);
            }

            return { count: ids.length, mutationId: "d" };
        },
        getByIds: async (ids: ReadonlyArray<string>) => ids.flatMap((id) => (store.has(id) ? [store.get(id)!] : [])),
        insert: upsert,
        query: async (vector: ReadonlyArray<number>, options?: { namespace?: string; returnMetadata?: string; topK?: number }) => {
            const matches = [...store.values()]
                .filter((stored) => options?.namespace === undefined || stored.namespace === options.namespace)
                .map((stored) => {
                    return {
                        id: stored.id,
                        metadata: options?.returnMetadata === "none" ? undefined : stored.metadata,
                        namespace: stored.namespace,
                        score: cosine([...vector], stored.values),
                    };
                })
                .toSorted((a, b) => b.score - a.score)
                .slice(0, options?.topK ?? 10);

            return { count: matches.length, matches };
        },
        upsert,
    };
};

const buildSchema = (required: boolean) => {
    const base = defineSchema({
        notes: defineTable({ body: v.string(), ownerId: v.string(), salary: v.string(), title: v.string() }).vectorize("body", {
            dimensions: 3,
            embed,
            metadata: ["title", "ownerId", "salary"],
            index: "notes_body",
        } as never),
        pages: defineTable({ body: v.string(), title: v.string() })
            .public()
            .vectorize("body", { dimensions: 3, embed, metadata: ["title"], index: "pages_body" } as never),
    });

    return required ? (base as any).rls("required") : base;
};

const tableOfId = (id: string): string | undefined => {
    if (id.startsWith("n_")) {
        return "notes";
    }

    return id.startsWith("p_") ? "pages" : undefined;
};

const setup = async (required = false) => {
    const schema = buildSchema(required);
    const sql = nodeSqlExec();

    runShardMigrations(sql, schema as never);

    const lunoraVectors = createVectors({ indexes: { notes_body: fakeIndex() as never, pages_body: fakeIndex() as never } });
    const onWrite = createVectorSyncHook({ allowSharedNamespace: true, schema: schema as never, vectors: createRowVectors(lunoraVectors) });
    const pending: Promise<void>[] = [];
    const raw: any = createShardCtxDb({
        clock: () => 1_700_000_000_000,
        onWrite: (event: any) => {
            pending.push(onWrite(event));
        },
        schema: schema as never,
        sql,
    });

    await raw.insert("notes", { _id: "n_alice", body: "alice says hello", ownerId: "alice", salary: "50k", title: "alice note" }, { allowExplicitId: true });
    await raw.insert(
        "notes",
        { _id: "n_bob", body: "bob says sesame", ownerId: "bob", salary: "250k", title: "BOB: acquisition target list" },
        { allowExplicitId: true },
    );
    await raw.insert("pages", { _id: "p_one", body: "public sesame page", title: "public page" }, { allowExplicitId: true });
    await Promise.all(pending);

    const db = required ? guardWriter(raw, schema as never, tableOfId) : raw;

    return { db, vectors: guardVectors(createContextVectors(lunoraVectors), schema as never, true) };
};

const ownNotes = definePolicy<TestContext>({
    on: "read",
    table: "notes",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});

const run = async <T>(chain: (builder: any) => any, ctx: { db: unknown; vectors: unknown }, body: (ctx: TestContext) => Promise<T>): Promise<T> =>
    chain(lunora.query)
        .query(async ({ ctx: inner }: { ctx: TestContext }) => body(inner))
        .handler(
            {
                auth: {
                    getIdentity: async () => {
                        return { roles: [], userId: "alice" };
                    },
                    userId: "alice",
                },
                ...ctx,
            },
            {},
        );

const search = (ctx: TestContext, q: string) => ctx.vectors.query("notes_body", { embed, input: q, topK: 10 });

const matchesOf = async <T = any>(ctx: TestContext, project: (match: any) => T = (match) => match): Promise<T[]> => {
    const { matches } = await search(ctx, "sesame");

    return matches.map((match: any) => project(match));
};

describe("ctx.vectors beside a guarded ctx.db", () => {
    it("control: under rls(), ctx.db hides bob's note from alice", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const ids = await run(
            (q) => q.use(rlsForTest([ownNotes])),
            ctx,
            async ({ db }) => {
                const { page } = await db.findMany("notes");

                return page.map((row: any) => row._id);
            },
        );

        expect(ids).toStrictEqual(["n_alice"]);
    });

    it("under rls(), query drops bob's note and keeps alice's match with its score and metadata", async () => {
        expect.assertions(3);

        const ctx = await setup();
        const unscoped = await ctx.vectors.query("notes_body", { embed, input: "sesame", topK: 10 });
        const matches = await run(
            (q) => q.use(rlsForTest([ownNotes])),
            ctx,
            async (inner) => matchesOf(inner),
        );

        // control: the unscoped search does see both rows, so the filter is what removed bob's
        expect(unscoped.matches.map((match: any) => match.id).toSorted((a: string, b: string) => a.localeCompare(b))).toStrictEqual(["n_alice", "n_bob"]);
        expect(matches.map((match: any) => match.id)).toStrictEqual(["n_alice"]);
        expect(matches[0]).toStrictEqual(unscoped.matches.find((match: any) => match.id === "n_alice"));
    });

    it("under rls(), the match count follows the dropped matches", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const { count } = await run(
            (q) => q.use(rlsForTest([ownNotes])),
            ctx,
            async (inner) => search(inner, "sesame"),
        );

        expect(count).toBe(1);
    });

    it("under rls(), getByIds with bob's id returns nothing, and alice's id still returns", async () => {
        expect.assertions(2);

        const ctx = await setup();

        await expect(
            run(
                (q) => q.use(rlsForTest([ownNotes])),
                ctx,
                async (inner) => inner.vectors.getByIds("notes_body", ["n_bob"]),
            ),
        ).resolves.toStrictEqual([]);

        const own = await run(
            (q) => q.use(rlsForTest([ownNotes])),
            ctx,
            async (inner) => inner.vectors.getByIds("notes_body", ["n_alice", "n_bob"]),
        );

        expect(own.map((record: any) => [record.id, record.metadata?.title])).toStrictEqual([["n_alice", "alice note"]]);
    });

    it("under rls(), the re-read is one batched read, not one per match", async () => {
        expect.assertions(1);

        const ctx = await setup();
        let reads = 0;
        const counting = {
            ...ctx.db,
            findMany: (...args: unknown[]) => {
                reads += 1;

                return ctx.db.findMany(...args);
            },
        };

        await run(
            (q) => q.use(rlsForTest([ownNotes])),
            { ...ctx, db: counting },
            async (inner) => search(inner, "sesame"),
        );

        // the policy read of the matches is the only db read
        expect(reads).toBe(1);
    });

    it("under mask(), query does not return the raw salary the mask redacts, and a control column is kept", async () => {
        expect.assertions(3);

        const ctx = await setup();
        const unscoped = await ctx.vectors.query("notes_body", { embed, input: "sesame", topK: 10 });
        const metadata = await run(
            (q) => q.use(mask({ notes: { salary: "redact" } } as never)),
            ctx,
            async (inner) => await matchesOf(inner, (match: any) => match.metadata),
        );

        // control: unscoped, the raw value is in the index
        expect(unscoped.matches.map((match: any) => match.metadata.salary)).toContain("250k");
        expect(metadata.map((entry: any) => entry.salary)).not.toContain("250k");
        expect(metadata.map((entry: any) => entry.title).toSorted((a: string, b: string) => a.localeCompare(b))).toStrictEqual([
            "alice note",
            "BOB: acquisition target list",
        ]);
    });

    it("under mask(), getByIds does not return the raw salary either", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const records = await run(
            (q) => q.use(mask({ notes: { salary: "redact" } } as never)),
            ctx,
            async (inner) => inner.vectors.getByIds("notes_body", ["n_bob"]),
        );

        expect(records.map((record: any) => record.metadata.salary)).toStrictEqual([null]);
    });

    it("under mask(), a metadata filter on the redacted column is refused", async () => {
        expect.assertions(1);

        const ctx = await setup();

        await expect(
            run(
                (q) => q.use(mask({ notes: { salary: "redact" } } as never)),
                ctx,
                async (inner) => inner.vectors.query("notes_body", { embed, filter: { salary: "250k" }, input: "sesame", topK: 10 }),
            ),
        ).rejects.toThrow(/salary/u);
    });

    it("under rls() then mask(), both apply", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const metadata = await run(
            (q) => q.use(rlsForTest([ownNotes])).use(mask({ notes: { salary: "redact" } } as never)),
            ctx,
            async (inner) => await matchesOf(inner, (match: any) => [match.id, match.metadata.salary]),
        );

        expect(metadata).toStrictEqual([["n_alice", null]]);
    });

    it("under mask() then rls(), both apply", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const metadata = await run(
            (q) => q.use(mask({ notes: { salary: "redact" } } as never)).use(rlsForTest([ownNotes])),
            ctx,
            async (inner) => await matchesOf(inner, (match: any) => [match.id, match.metadata.salary]),
        );

        expect(metadata).toStrictEqual([["n_alice", null]]);
    });

    it('control: under .rls("required") with no rls() step, ctx.db refuses the protected table', async () => {
        expect.assertions(1);

        const ctx = await setup(true);

        await expect(
            run(
                (q) => q,
                ctx,
                async ({ db }) => db.findMany("notes"),
            ),
        ).rejects.toThrow(/RLS|denied|protected/iu);
    });

    it('under .rls("required") with no rls() step, query and getByIds on the protected table are refused like ctx.db', async () => {
        expect.assertions(3);

        const ctx = await setup(true);
        const viaDb = await run(
            (q) => q,
            ctx,
            async ({ db }) => db.findMany("notes"),
        ).catch((error: unknown) => error);

        await expect(
            run(
                (q) => q,
                ctx,
                async (inner) => search(inner, "sesame"),
            ),
        ).rejects.toThrow((viaDb as Error).message);
        await expect(
            run(
                (q) => q,
                ctx,
                async (inner) => inner.vectors.getByIds("notes_body", ["n_bob"]),
            ),
        ).rejects.toThrow(/RLS|denied|protected/iu);
        await expect(
            run(
                (q) => q.use(mask({ notes: { salary: "redact" } } as never)),
                ctx,
                async (inner) => search(inner, "sesame"),
            ),
        ).rejects.toThrow(/RLS|denied|protected/iu);
    });

    it('under .rls("required"), a .public() table\'s index still works without a policy step', async () => {
        expect.assertions(1);

        const ctx = await setup(true);
        const matches = await run(
            (q) => q,
            ctx,
            async (inner) => {
                const { matches: found } = await inner.vectors.query("pages_body", { embed, input: "sesame", topK: 10 });

                return found;
            },
        );

        expect(matches.map((match: any) => match.id)).toStrictEqual(["p_one"]);
    });

    it('under .rls("required") with an rls() step covering the table, the policy scopes the search', async () => {
        expect.assertions(1);

        const ctx = await setup(true);
        const ids = await run(
            (q) => q.use(rlsForTest([ownNotes])),
            ctx,
            async (inner) => matchesOf(inner, (match) => match.id),
        );

        expect(ids).toStrictEqual(["n_alice"]);
    });

    it("an unscoped ctx without rls() or mask() still searches every row (no policy, no change)", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const ids = await run(
            (q) => q,
            ctx,
            async (inner) => matchesOf(inner, (match) => match.id),
        );

        expect(ids.toSorted((a: string, b: string) => a.localeCompare(b))).toStrictEqual(["n_alice", "n_bob"]);
    });
});
