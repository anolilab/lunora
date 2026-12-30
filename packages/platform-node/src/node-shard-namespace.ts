import { LunoraError } from "@lunora/errors";
import type { DirectShardDirectory, ShardStub } from "@lunora/platform";
import type { ShardNamespaceLike } from "@lunora/runtime";

import { createShardRequest, requestFor } from "./shard-request";

/**
 * `stub` with the `fetch` of a Durable Object stub on Cloudflare, which takes a URL and an init as well as a `Request`: the worker
 * sends requests, while the scheduler and an app's own code may do either. A stub from a directory other than the registry's may
 * build on the `Request` it is given, so it gets the platform's own.
 */
const callable = (stub: ShardStub): ShardStub => {
    const fetchStub = async (input: Request | URL | string, init?: RequestInit): Promise<Response> => {
        const request = init === undefined && typeof input === "object" && !(input instanceof URL) ? input : new Request(input, init);

        return stub.fetch(requestFor(stub, request));
    };

    return { fetch: fetchStub, takesShardRequest: stub.takesShardRequest };
};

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
