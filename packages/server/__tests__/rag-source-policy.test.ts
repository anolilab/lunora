/**
 * `@lunora/ai/rag` retrieval over an index that `ragSyncTriggers` feeds from a table: the chunk text is a copy
 * of a column, so `retrieve` must hold it to what the procedure's `ctx.db` shows of the source row. Under
 * `rls()` a hidden row's chunk is dropped, under `mask()` the redacted column's text is never returned raw, and
 * under `.rls("required")` without an `rls()` step the guarded `ctx.db` refuses the read.
 *
 * The shard store, `rls()`, `mask()`, the guards, `defineRag`, `ragSyncTriggers` and the BM25 lexical store are
 * the real ones. Stubbed: the Vectorize index (in-memory cosine), the embedding model (letter counts), the
 * scheduler (its args run through the documented `reindex` body) and the trigger dispatcher.
 */
import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, guardVectors, guardWriter, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import defineRag from "../../ai/src/rag/define-rag";
import bm25LexicalStore from "../../ai/src/rag/lexical-store";
import matchesMetadataFilter from "../../ai/src/rag/metadata-filter";
import { ragSyncTriggers } from "../../ai/src/rag/sync";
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

/** Toy embedding: letter counts of a, e, s. */
const embedText = (input: string): number[] => {
    const lower = input.toLowerCase();

    return [[...lower.matchAll(/a/gu)].length + 1, [...lower.matchAll(/e/gu)].length + 1, [...lower.matchAll(/s/gu)].length + 1];
};

/** AI SDK embedding model double over the toy embedding. */
const embeddingModel = {
    doEmbed: async ({ values }: { values: string[] }) => {
        return { embeddings: values.map((value) => embedText(value)), warnings: [] };
    },
    maxEmbeddingsPerCall: 100,
    modelId: "toy",
    provider: "toy",
    specificationVersion: "v3",
    supportsParallelCalls: true,
} as never;

/** Minimal in-memory Vectorize index. */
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
        query: async (
            vector: ReadonlyArray<number>,
            options?: { filter?: Record<string, unknown>; namespace?: string; returnMetadata?: string; topK?: number },
        ) => {
            const matches = [...store.values()]
                .filter((stored) => options?.namespace === undefined || stored.namespace === options.namespace)
                // Vectorize applies the metadata filter server-side.
                .filter((stored) => matchesMetadataFilter(stored.metadata, options?.filter))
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
        // The table-backed vectorize index only shows the ctx.vectors guard is live in this harness.
        notes: defineTable({ body: v.string(), ownerId: v.string() }).vectorize("body", {
            dimensions: 3,
            embed: embedText,
            index: "notes_body",
            metadata: ["ownerId"],
        } as never),
    });

    return required ? (base as any).rls("required") : base;
};

const ALICE_BODY = "alice says hello";
const BOB_BODY = "bob says sesame: acquisition target list";

const docsRag = (lexical?: ReturnType<typeof bm25LexicalStore>) =>
    defineRag({
        allowSharedNamespace: true,
        embeddingModel,
        index: "notes_rag",
        source: { field: "body", table: "notes" },
        ...(lexical === undefined ? {} : { lexicalStore: lexical }),
    });

const setup = async (required = false, lexical?: ReturnType<typeof bm25LexicalStore>, metadata?: (doc: Record<string, unknown>) => Record<string, unknown>) => {
    const schema = buildSchema(required);
    const sql = nodeSqlExec();

    runShardMigrations(sql, schema as never);

    const lunoraVectors = createVectors({ indexes: { notes_body: fakeIndex() as never, notes_rag: fakeIndex() as never } });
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

    const bare = createContextVectors(lunoraVectors);
    const vectors = guardVectors(bare as never, schema as never, true);

    // ragSyncTriggers wired as documented; the trigger's scheduled args are run through the documented action body.
    const scheduled: Record<string, unknown>[] = [];
    const sync = ragSyncTriggers({
        action: { __lunoraRef: "notes:reindex" },
        text: (doc) => doc["body"] as string,
        ...(metadata === undefined ? {} : { metadata }),
    });
    const triggerContext = {
        scheduler: {
            runAfter: async (_delay: number, _target: unknown, args?: Record<string, unknown>) => {
                scheduled.push(args ?? {});

                return "job";
            },
        },
    };

    for (const row of [
        { _id: "n_alice", body: ALICE_BODY, ownerId: "alice" },
        { _id: "n_bob", body: BOB_BODY, ownerId: "bob" },
    ]) {
        // eslint-disable-next-line no-await-in-loop -- rows are written in order so the scheduled args keep it
        await raw.insert("notes", row, { allowExplicitId: true });
        // eslint-disable-next-line no-await-in-loop -- same ordering
        await sync.afterInsert(triggerContext, { doc: row, id: row._id });
    }

    await Promise.all(pending);

    // The `reindex` internal action (trusted dispatch, raw ctx).
    const rag = docsRag(lexical)({ vectors: bare as never });

    for (const args of scheduled) {
        // eslint-disable-next-line no-await-in-loop -- indexed in scheduled order
        await rag.index({ id: args["id"] as string, metadata: args["metadata"] as Record<string, unknown> | undefined, text: args["text"] as string });
    }

    const tableOfId = (id: string): string | undefined => (id.startsWith("n_") ? "notes" : undefined);
    const db = required ? guardWriter(raw, schema as never, tableOfId) : raw;

    return { bare, db, vectors };
};

const ownerMetadata = (doc: Record<string, unknown>): Record<string, unknown> => {
    return { ownerId: doc["ownerId"] };
};

const ownNotes = definePolicy<TestContext>({
    on: "read",
    table: "notes",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});

const run = async <T>(chain: (builder: any) => any, ctx: { db: unknown; vectors: unknown }, body: (ctx: TestContext) => Promise<T>): Promise<T> =>
    chain(lunora.action)
        .action(async ({ ctx: inner }: { ctx: TestContext }) => body(inner))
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

const retrievedText = async (ctx: TestContext, lexical?: ReturnType<typeof bm25LexicalStore>): Promise<string[]> => {
    const { chunks } = await docsRag(lexical)(ctx).retrieve("bob sesame acquisition", { topK: 10 });

    return chunks.map((chunk) => chunk.text);
};

describe('rag.retrieve over a table-fed index follows the source table\'s rls()/mask()/.rls("required")', () => {
    it("control: under rls(), ctx.vectors.query on the table-backed index drops bob's row", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const ids = await run(
            (q) => q.use(rlsForTest([ownNotes])),
            ctx,
            async (inner) => {
                const { matches } = await inner.vectors.query("notes_body", { embed: embedText, input: "sesame", topK: 10 });

                return matches.map((m: any) => m.id);
            },
        );

        expect(ids).toStrictEqual(["n_alice"]);
    });

    it("control: under rls(), ctx.db hides bob's note from alice", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const bodies = await run(
            (q) => q.use(rlsForTest([ownNotes])),
            ctx,
            async ({ db }) => {
                const { page } = await db.findMany("notes");

                return page.map((row: any) => row.body);
            },
        );

        expect(bodies).toStrictEqual([ALICE_BODY]);
    });

    it("control: with metadata + the documented rlsFilter (the RAG's own gate), retrieve drops bob's chunk", async () => {
        expect.assertions(1);

        const ctx = await setup(false, undefined, ownerMetadata);
        const scopedRag = defineRag({
            allowSharedNamespace: true,
            embeddingModel,
            index: "notes_rag",
            rlsFilter: (auth) => {
                return { ownerId: (auth as { userId: string }).userId };
            },
        });
        const texts = await run(
            (q) => q,
            ctx,
            async (inner) => {
                const { chunks } = await scopedRag(inner).retrieve("bob sesame acquisition", { topK: 10 });

                return chunks.map((chunk) => chunk.text);
            },
        );

        expect(texts).toStrictEqual([ALICE_BODY]);
    });

    it("control: with no policy step, rag.retrieve returns both notes", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const texts = await run(
            (q) => q,
            ctx,
            async (inner) => retrievedText(inner),
        );

        expect(new Set(texts)).toStrictEqual(new Set([ALICE_BODY, BOB_BODY]));
    });

    it("under rls(), rag.retrieve returns only the caller's own note", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const texts = await run(
            (q) => q.use(rlsForTest([ownNotes])),
            ctx,
            async (inner) => retrievedText(inner),
        );

        expect(texts).toStrictEqual([ALICE_BODY]);
    });

    it("under rls(), the lexical leg alone does not return the text of bob's note", async () => {
        expect.assertions(1);

        const lexical = bm25LexicalStore();
        const ctx = await setup(false, lexical);
        // Vector leg emptied, so only the lexical store can contribute.
        const noVectors = {
            ...ctx,
            vectors: {
                ...(ctx.vectors as object),
                query: async () => {
                    return { count: 0, matches: [] };
                },
            },
        };
        const texts = await run(
            (q) => q.use(rlsForTest([ownNotes])),
            noVectors,
            async (inner) => retrievedText(inner, lexical),
        );

        expect(texts.join("\n")).not.toContain("acquisition target list");
    });

    it("control: under mask(), ctx.db redacts the body column", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const bodies = await run(
            (q) => q.use(mask({ notes: { body: "redact" } } as never)),
            ctx,
            async ({ db }) => {
                const { page } = await db.findMany("notes");

                return page.map((row: any) => row.body);
            },
        );

        expect(bodies.join("\n")).not.toContain("acquisition target list");
    });

    it("under mask(), rag.retrieve does not return the raw body the mask redacts", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const texts = await run(
            (q) => q.use(mask({ notes: { body: "redact" } } as never)),
            ctx,
            async (inner) => retrievedText(inner),
        );

        expect(texts.join("\n")).not.toContain("acquisition target list");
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
        ).rejects.toThrow(/notes/u);
    });

    it('under .rls("required") with no rls() step, rag.retrieve is refused like ctx.db', async () => {
        expect.assertions(1);

        const ctx = await setup(true);

        await expect(
            run(
                (q) => q,
                ctx,
                async (inner) => retrievedText(inner),
            ),
        ).rejects.toThrow(/notes/u);
    });

    it('under .rls("required") with an rls() step, rag.retrieve returns the caller\'s own note', async () => {
        expect.assertions(1);

        const ctx = await setup(true);
        const texts = await run(
            (q) => q.use(rlsForTest([ownNotes])),
            ctx,
            async (inner) => retrievedText(inner),
        );

        expect(texts).toStrictEqual([ALICE_BODY]);
    });

    it("drops a chunk whose source text has changed since it was indexed", async () => {
        expect.assertions(1);

        const ctx = await setup();
        const texts = await run(
            (q) => q,
            ctx,
            async (inner) => {
                await inner.db.patch("notes", "n_bob", { body: "bob says something else" });

                return retrievedText(inner);
            },
        );

        expect(texts).toStrictEqual([ALICE_BODY]);
    });

    describe("chunk metadata copied from the row", () => {
        const maskOwner = (q: any) => q.use(mask({ notes: { ownerId: "redact" } } as never));

        const retrieveWith = async (ctx: TestContext, options: Record<string, unknown> = {}, lexical?: ReturnType<typeof bm25LexicalStore>) => {
            const { chunks, sources } = await docsRag(lexical)(ctx).retrieve("bob sesame acquisition", { topK: 10, ...options });

            return { chunks, sources };
        };

        const sourceIds = async (ctx: TestContext, options: Record<string, unknown>, lexical?: ReturnType<typeof bm25LexicalStore>): Promise<string[]> => {
            const { sources } = await retrieveWith(ctx, options, lexical);

            return sources.map((source) => source.id);
        };

        it("control: with no mask, retrieve returns the metadata as the row holds it", async () => {
            expect.assertions(2);

            const ctx = await setup(false, undefined, ownerMetadata);
            const { chunks, sources } = await run(
                (q) => q,
                ctx,
                async (inner) => retrieveWith(inner),
            );

            expect(new Set(chunks.map((chunk) => chunk.metadata?.["ownerId"]))).toStrictEqual(new Set(["alice", "bob"]));
            expect(new Set(sources.map((source) => source.metadata?.["ownerId"]))).toStrictEqual(new Set(["alice", "bob"]));
        });

        it("control: under mask(), ctx.db redacts the ownerId column", async () => {
            expect.assertions(1);

            const ctx = await setup(false, undefined, ownerMetadata);
            const owners = await run(maskOwner, ctx, async ({ db }) => {
                const { page } = await db.findMany("notes");

                return page.map((row: any) => row.ownerId);
            });

            expect(owners).toStrictEqual([null, null]);
        });

        it("under mask(), retrieve returns a masked metadata column as the mask shows it, never raw", async () => {
            expect.assertions(2);

            const ctx = await setup(false, undefined, ownerMetadata);
            const { chunks, sources } = await run(maskOwner, ctx, async (inner) => retrieveWith(inner));

            expect(chunks.map((chunk) => chunk.metadata)).toStrictEqual([{ ownerId: null }, { ownerId: null }]);
            expect(sources.map((source) => source.metadata)).toStrictEqual([{ ownerId: null }, { ownerId: null }]);
        });

        it("drops a metadata key that is not a column of the row, since the row cannot say what the caller may read of it", async () => {
            expect.assertions(1);

            const ctx = await setup(false, undefined, (doc) => {
                return { owner: doc["ownerId"], ownerId: doc["ownerId"] };
            });
            const { chunks } = await run(maskOwner, ctx, async (inner) => retrieveWith(inner));

            expect(chunks.map((chunk) => chunk.metadata)).toStrictEqual([{ ownerId: null }, { ownerId: null }]);
        });

        it("control: with no mask, a caller filter on the metadata column narrows as usual", async () => {
            expect.assertions(2);

            const ctx = await setup(false, undefined, ownerMetadata);
            const { eq, ne } = await run(
                (q) => q,
                ctx,
                async (inner) => {
                    return {
                        eq: await sourceIds(inner, { filter: { ownerId: "bob" } }),
                        ne: await sourceIds(inner, { filter: { ownerId: { $ne: "bob" } } }),
                    };
                },
            );

            expect(eq).toStrictEqual(["n_bob"]);
            expect(ne).toStrictEqual(["n_alice"]);
        });

        it("under mask(), a caller filter on the masked column matches nothing, so it cannot test the raw value", async () => {
            expect.assertions(2);

            const ctx = await setup(false, undefined, ownerMetadata);
            const { eq, ne } = await run(maskOwner, ctx, async (inner) => {
                return {
                    eq: await sourceIds(inner, { filter: { ownerId: "bob" } }),
                    ne: await sourceIds(inner, { filter: { ownerId: { $ne: "bob" } } }),
                };
            });

            expect(eq).toStrictEqual([]);
            expect(ne).toStrictEqual([]);
        });

        it("under mask(), the lexical leg alone does not answer a filter on the masked column either", async () => {
            expect.assertions(2);

            const lexical = bm25LexicalStore();
            const ctx = await setup(false, lexical, ownerMetadata);
            const noVectors = {
                ...ctx,
                vectors: {
                    ...(ctx.vectors as object),
                    query: async () => {
                        return { count: 0, matches: [] };
                    },
                },
            };
            const unmasked = await run(
                (q) => q,
                noVectors,
                async (inner) => sourceIds(inner, { filter: { ownerId: "bob" } }, lexical),
            );
            const masked = await run(maskOwner, noVectors, async (inner) => sourceIds(inner, { filter: { ownerId: "bob" } }, lexical));

            expect(unmasked).toStrictEqual(["n_bob"]);
            expect(masked).toStrictEqual([]);
        });

        it("checks a caller filter on the shared chunk when the vector and lexical legs both find it", async () => {
            expect.assertions(2);

            const lexical = bm25LexicalStore();
            const ctx = await setup(false, lexical, ownerMetadata);
            const unmasked = await run(
                (q) => q,
                ctx,
                async (inner) => retrieveWith(inner, { filter: { ownerId: "alice" } }, lexical),
            );
            const masked = await run(maskOwner, ctx, async (inner) => sourceIds(inner, { filter: { ownerId: "alice" } }, lexical));

            expect(unmasked.chunks.map((chunk) => [chunk.sourceId, chunk.metadata])).toStrictEqual([["n_alice", { ownerId: "alice" }]]);
            expect(masked).toStrictEqual([]);
        });

        it("keeps an rlsFilter key on a masked column in force, since the server derives it", async () => {
            expect.assertions(1);

            const ctx = await setup(false, undefined, ownerMetadata);
            const scopedRag = defineRag({
                allowSharedNamespace: true,
                embeddingModel,
                index: "notes_rag",
                rlsFilter: (auth) => {
                    return { ownerId: (auth as { userId: string }).userId };
                },
                source: { field: "body", table: "notes" },
            });
            const chunks = await run(maskOwner, ctx, async (inner) => {
                const result = await scopedRag(inner).retrieve("bob sesame acquisition", { filter: { ownerId: "bob" }, topK: 10 });

                return result.chunks.map((chunk) => [chunk.sourceId, chunk.metadata]);
            });

            // The caller's `ownerId: "bob"` is overridden by the rlsFilter's `alice`, so only alice's
            // note matches, and its metadata reads as the mask shows it.
            expect(chunks).toStrictEqual([["n_alice", { ownerId: null }]]);
        });
    });

    describe("chunkContext neighbours", () => {
        const chunkedRag = defineRag({
            allowSharedNamespace: true,
            chunkOverlap: 0,
            chunkSize: 10,
            embeddingModel,
            index: "notes_rag",
            source: { field: "body", table: "notes" },
        });
        const ORIGINAL = "aaaaaaaaaabbbbbbbbbbcccccccccc";

        const neighbourTexts = async (edited: string | undefined): Promise<string[]> => {
            const ctx = await setup();

            await ctx.db.insert("notes", { _id: "n_long", body: ORIGINAL, ownerId: "alice" }, { allowExplicitId: true });
            await chunkedRag({ vectors: ctx.bare as never }).index({ id: "n_long", text: ORIGINAL });

            return run(
                (q) => q,
                ctx,
                async (inner) => {
                    if (edited !== undefined) {
                        await inner.db.patch("notes", "n_long", { body: edited });
                    }

                    const { chunks } = await chunkedRag(inner).retrieve("aaaaaaaaaa", { chunkContext: { after: 1, before: 1 }, topK: 10 });

                    return chunks.filter((chunk) => chunk.sourceId === "n_long").map((chunk) => chunk.text);
                },
            );
        };

        it("control: an unchanged row's neighbours are stitched in", async () => {
            expect.assertions(1);

            const texts = await neighbourTexts(undefined);

            expect(texts.join("|")).toContain("aaaaaaaaaa\nbbbbbbbbbb");
        });

        it("leaves out a neighbour whose text is no longer part of the row", async () => {
            expect.assertions(2);

            const texts = await neighbourTexts("aaaaaaaaaaXXXXXXXXXXcccccccccc");

            expect(texts.join("|")).not.toContain("bbbbbbbbbb");
            expect(texts.join("|")).toContain("aaaaaaaaaa");
        });
    });
});
