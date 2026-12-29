import { LunoraError } from "@lunora/errors";
import type { DirectShardDirectory, ShardStub } from "@lunora/platform";
import type { ShardNamespaceLike } from "@lunora/runtime";

import { createShardRequest, requestFor } from "./shard-request";

/** `stub` as the worker can call it: one from a directory other than the registry's may build on the `Request` it is given. */
const callable = (stub: ShardStub): ShardStub => (stub.takesShardRequest === true ? stub : { fetch: (request) => stub.fetch(requestFor(stub, request)) });

/**
 * Present the node shard registry as the `ShardNamespaceLike` a worker is built
 * over (`createWorker({ shardDO })`).
 *
 * The registry names its id derivation `idForName`, which is the
 * `ShardDirectory` spelling; the worker reads Cloudflare's `idFromName`. Both
 * return the key itself here, so a stub from either route reaches the same shard.
 */
export const createNodeShardNamespace = (directory: DirectShardDirectory): ShardNamespaceLike => {
    return {
        createRequest: createShardRequest,
        get: (id) => {
            if (directory.get === undefined) {
                throw new LunoraError("INTERNAL", "@lunora/platform-node: this shard directory has no id-based lookup");
            }

            return callable(directory.get(id));
        },
        getByName: (name) => callable(directory.getByName(name)),
        idFromName: (name) => directory.idForName?.(name) ?? name,
    };
};
