import type { ExecutionContextLike, ScheduledControllerLike, ShardNamespaceLike } from "lunorash/runtime";

import { defineApp } from "../lunora/_generated/app.js";

interface Env extends Record<string, unknown> {
    ADMIN_REVOCATIONS: ShardNamespaceLike;
    SHARD: ShardNamespaceLike;
    SHARD_REGISTRY: ShardNamespaceLike;
}

/**
 * Worker entry for the leaderboard benchmark. No auth and no row-level security:
 * the benchmark measures the live-query path, and every league is a throwaway
 * shard that the harness creates and abandons.
 */
const app = defineApp<Env>()
    .shard((env) => env.SHARD)
    .adminRevocations((env) => env.ADMIN_REVOCATIONS)
    .shardRegistry((env) => env.SHARD_REGISTRY)
    .extend(() => {
        return { allowUnauthenticatedShardAccess: true };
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
