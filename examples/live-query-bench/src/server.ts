import type { ExecutionContextLike, ScheduledControllerLike, ShardNamespaceLike } from "lunorash/runtime";

import { defineApp } from "../lunora/_generated/app.js";

interface Env extends Record<string, unknown> {
    ADMIN_REVOCATIONS: ShardNamespaceLike;
    /** "1" in a local `.dev.vars` opens the shard to unauthenticated calls. Unset, a deployed copy keeps it behind auth. */
    BENCH_OPEN_SHARD?: string;
    SHARD: ShardNamespaceLike;
    SHARD_REGISTRY: ShardNamespaceLike;
}

/**
 * Worker entry for the leaderboard benchmark. The benchmark measures the
 * live-query path without auth or row-level security, and every league is a
 * throwaway shard that the harness creates and abandons. That openness is for
 * the local dev server only: it is on when `BENCH_OPEN_SHARD=1` is in `.dev.vars`.
 * A deployed Worker, which has no such variable, refuses a caller with no
 * identity on every shard, the default one included.
 */
const app = defineApp<Env>()
    .shard((env) => env.SHARD)
    .adminRevocations((env) => env.ADMIN_REVOCATIONS)
    .shardRegistry((env) => env.SHARD_REGISTRY)
    .extend((env) => {
        const open = env.BENCH_OPEN_SHARD === "1";

        // `authorizeShard` runs for every shard, the default one included, so with the flag off the default shard needs a
        // signed-in caller too. `allowUnauthenticatedShardAccess` alone exempts the default shard.
        return {
            allowUnauthenticatedShardAccess: open,
            authorizeShard: ({ identity }) => open || identity !== null,
        };
    })
    .build();

export const { ShardDO } = app;
export { AdminRevocationDO } from "../lunora/_generated/adminRevocations.js";
export { ShardRegistryDO } from "../lunora/_generated/shardRegistry.js";

export default {
    email(message: unknown, env: Env, context: ExecutionContextLike): Promise<void> {
        return app.email?.(message, env, context) ?? Promise.resolve();
    },
    fetch(request: Request, env: Env, context: ExecutionContextLike): Promise<Response> | Response {
        return app.fetch(request, env, context);
    },
    queue(batch: unknown, env: Env, context: ExecutionContextLike): Promise<void> {
        return app.queue?.(batch, env, context) ?? Promise.resolve();
    },
    scheduled(controller: ScheduledControllerLike, env: Env, context: ExecutionContextLike): Promise<void> {
        return app.scheduled(controller, env, context);
    },
};
