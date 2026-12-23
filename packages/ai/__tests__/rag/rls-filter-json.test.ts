/**
 * `rlsFilter` is the tenant scope of a retrieval, and the Vectorize binding sends it as JSON. A
 * value JSON drops (`{ orgId: undefined }`, what a claim missing from the identity yields) would
 * reach the service as no tenant key at all, so `retrieve` refuses it instead.
 *
 * Stubbed: the Vectorize binding, reduced to its JSON transport plus the package's own matcher,
 * and `embed`.
 */
import type { EmbeddingModel } from "ai";
import { describe, expect, it, vi } from "vitest";

import defineRag from "../../src/rag/define-rag";
import matchesMetadataFilter from "../../src/rag/metadata-filter";
import type { RagContext, RagVectors } from "../../src/rag/types";

vi.mock(import("ai"), async (importOriginal) => {
    const actual = await importOriginal<typeof import("ai")>();

    return {
        ...actual,
        embed: (async () => {
            return { embedding: [0.1, 0.2, 0.3], usage: { tokens: 1 } };
        }) as unknown as typeof actual.embed,
    };
});

interface Stored {
    id: string;
    metadata?: Record<string, unknown>;
}

/** Vectorize double: the filter crosses a JSON boundary, as the binding sends it. */
const jsonWireVectors = (): RagVectors => {
    const store = new Map<string, Stored>();

    return {
        deleteByIds: async () => undefined,
        getByIds: async (_index, ids) => ids.flatMap((id) => (store.has(id) ? [store.get(id) as Stored] : [])),
        query: async (_index, input) => {
            // eslint-disable-next-line unicorn/prefer-structured-clone -- the JSON round trip IS the binding's transport; structuredClone keeps undefined
            const wireFilter = JSON.parse(JSON.stringify(input.filter ?? {})) as Record<string, unknown>;
            const matches = [...store.values()]
                .filter((record) => matchesMetadataFilter(record.metadata, wireFilter))
                .map((record) => {
                    return { id: record.id, metadata: record.metadata, score: 0.9 };
                });

            return { count: matches.length, matches };
        },
        upsert: async (_index, input) => {
            store.set(input.id, { id: input.id, metadata: input.metadata });
        },
    };
};

const ctxFor = (vectors: RagVectors, identity: Record<string, unknown> | null): RagContext => {
    return {
        ai: { embeddingModel: () => ({ modelId: "stub" }) as unknown as EmbeddingModel },
        // The shape of `ctx.auth`: claims live behind `getIdentity()`, not on the object.
        auth: { getIdentity: async () => identity, userId: identity === null ? null : "u" },
        vectors,
    };
};

/** The documented `rlsFilter`: the org claim read from the verified identity. */
const docs = defineRag({
    allowSharedNamespace: true,
    index: "docs",
    rlsFilter: async (auth) => {
        const identity = await (auth as { getIdentity: () => Promise<Record<string, unknown> | null> }).getIdentity();

        return { orgId: identity?.["orgId"] };
    },
});

const seed = async (vectors: RagVectors): Promise<void> => {
    const indexer = docs(ctxFor(vectors, null));

    await indexer.index({ id: "a-plan", metadata: { kind: "doc", orgId: "org-a" }, text: "org a secret launch plan" });
    await indexer.index({ id: "b-plan", metadata: { kind: "doc", orgId: "org-b" }, text: "org b secret launch plan" });
};

describe("defineRag rlsFilter values JSON cannot carry", () => {
    it("control: a caller with an org claim retrieves only its own org's chunks", async () => {
        expect.assertions(1);

        const vectors = jsonWireVectors();

        await seed(vectors);

        const result = await docs(ctxFor(vectors, { orgId: "org-a" })).retrieve("launch plan");

        expect(result.sources.map((source) => source.id)).toStrictEqual(["a-plan"]);
    });

    it("refuses an rlsFilter that resolves the tenant key to undefined", async () => {
        expect.assertions(1);

        const vectors = jsonWireVectors();

        await seed(vectors);

        await expect(docs(ctxFor(vectors, null)).retrieve("launch plan")).rejects.toThrow(/rlsFilter.*undefined at "orgId"/u);
    });

    it("refuses it also when the caller's filter keeps other keys that would scope nothing by tenant", async () => {
        expect.assertions(1);

        const vectors = jsonWireVectors();

        await seed(vectors);

        await expect(docs(ctxFor(vectors, null)).retrieve("launch plan", { filter: { kind: "doc" } })).rejects.toThrow(/undefined at "orgId"/u);
    });

    it("refuses other values JSON drops or rewrites, at any depth", async () => {
        expect.assertions(6);

        const vectors = jsonWireVectors();
        const withFilter = (filter: Record<string, unknown>) =>
            defineRag({ allowSharedNamespace: true, index: "docs", rlsFilter: () => filter })(ctxFor(vectors, null)).retrieve("q");

        await expect(withFilter({ orgId: { $eq: undefined } })).rejects.toThrow(/undefined at "orgId.\$eq"/u);
        await expect(withFilter({ orgId: { $in: ["org-a", undefined] } })).rejects.toThrow(/undefined at "orgId.\$in\[1\]"/u);
        await expect(withFilter({ orgId: () => "org-a" })).rejects.toThrow(/a function at "orgId"/u);
        await expect(withFilter({ score: Number.NaN })).rejects.toThrow(/non-finite number at "score"/u);
        await expect(withFilter({ orgId: 1n })).rejects.toThrow(/a bigint at "orgId"/u);
        await expect(withFilter({ orgId: new Map([["id", "org-a"]]) })).rejects.toThrow(/object JSON does not preserve at "orgId"/u);
    });

    it("control: undefined (no constraint), {} and null values stay legal", async () => {
        expect.assertions(3);

        const vectors = jsonWireVectors();

        await seed(vectors);

        const run = async (result: Record<string, unknown> | undefined): Promise<Set<string>> => {
            const { sources } = await defineRag({ allowSharedNamespace: true, index: "docs", rlsFilter: () => result })(ctxFor(vectors, null)).retrieve(
                "launch plan",
            );

            return new Set(sources.map((source) => source.id));
        };

        await expect(run(undefined)).resolves.toStrictEqual(new Set(["a-plan", "b-plan"]));
        await expect(run({})).resolves.toStrictEqual(new Set(["a-plan", "b-plan"]));
        await expect(run({ orgId: null })).resolves.toStrictEqual(new Set());
    });
});
