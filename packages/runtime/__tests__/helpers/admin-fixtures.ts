/**
 * Doubles shared by the admin endpoint tests. Not a `*.test.ts`, so vitest does
 * not collect it.
 */
import type { ExecutionContextLike } from "../../src/create-worker";
import type { ShardNamespaceLike } from "../../src/resolve-shard";

const fakeContext: ExecutionContextLike = {
    passThroughOnException: () => undefined,
    waitUntil: () => undefined,
};

/** A shard namespace for tests whose request must never depend on a shard's answer. */
const noopNamespace: ShardNamespaceLike = {
    get: () => {
        return { fetch: async () => new Response("not used", { status: 200 }) };
    },
    idFromName: (name) => {
        return { __name: name };
    },
};

export { fakeContext, noopNamespace };
