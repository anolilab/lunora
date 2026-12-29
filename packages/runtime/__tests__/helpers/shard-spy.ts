/**
 * Shard namespace doubles shared by the worker tests. Not a `*.test.ts`, so
 * vitest's `__tests__/*.test.ts` include pattern does not collect it.
 */
import type { ShardNamespaceLike } from "../../src/resolve-shard";

interface ShardSpy {
    /** Records the (shardKey, forwarded request) for each forward. */
    calls: { request: Request; shardKey: string }[];
    namespace: ShardNamespaceLike;
    /** Override the stub response for the next call. */
    response: Response;
}

/** A shard double that records which shard each request went to and answers `response`. */
const createShardSpy = (response = new Response("ok", { status: 200 })): ShardSpy => {
    const calls: { request: Request; shardKey: string }[] = [];

    const spy = { calls, response } as ShardSpy;

    spy.namespace = {
        get: (id) => {
            const shardKey = (id as { __name: string }).__name;

            return {
                fetch: async (request: Request) => {
                    calls.push({ request, shardKey });

                    return spy.response;
                },
            };
        },
        idFromName: (name) => {
            return { __name: name };
        },
    };

    return spy;
};

/** A shard double that records every request it is handed and always succeeds. */
const createSeenShardSpy = (): { namespace: ShardNamespaceLike; seen: Request[] } => {
    const seen: Request[] = [];

    return {
        namespace: {
            get: () => {
                return {
                    fetch: (request: Request) => {
                        seen.push(request);

                        return Promise.resolve(Response.json({ result: { ok: true } }));
                    },
                };
            },
            idFromName: (name) => name,
        },
        seen,
    };
};

export type { ShardSpy };
export { createSeenShardSpy, createShardSpy };
