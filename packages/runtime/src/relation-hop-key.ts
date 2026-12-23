/**
 * The key that signs reverse-relation hops when `LUNORA_SCHEDULER_SECRET` is not set.
 *
 * It is minted once, on first request, by the reserved shard instance
 * `RELATION_HOP_KEY_INSTANCE` and persisted in that instance's SQLite, so it survives
 * restarts and is the same for the worker and every shard of the deployment. The instance
 * name carries `LUNORA_ROLE_PREFIX`, which `resolveShard` refuses for every client-supplied
 * shard key, and the key route exists only on that instance and is reachable only through
 * a Durable Object stub, so no client request can read it.
 *
 * Cached per isolate as a plain string: workerd refuses I/O objects (a stub, a pending
 * promise) created in one request being used in another. Keyed by namespace so two apps in
 * one isolate (tests) never share a key.
 */
import { RELATION_HOP_KEY_INSTANCE, RELATION_HOP_KEY_PATH } from "../../../shared/relation-hop";
import type { ShardNamespaceLike } from "./resolve-shard";

const MIN_KEY_LENGTH = 32;

const cache = new WeakMap<object, string>();

/**
 * The deployment's derived key, or `undefined` when the holder cannot be reached or answers
 * garbage (the caller then treats the hop as unauthenticated and fails closed).
 */
const resolveRelationHopKey = async (namespace: ShardNamespaceLike | undefined): Promise<string | undefined> => {
    if (namespace === undefined) {
        return undefined;
    }

    const cached = cache.get(namespace);

    if (cached !== undefined) {
        return cached;
    }

    try {
        // Not `resolveShard`: its reserved-prefix refusal is what keeps clients off this name.
        const stub = namespace.getByName?.(RELATION_HOP_KEY_INSTANCE) ?? namespace.get(namespace.idFromName(RELATION_HOP_KEY_INSTANCE));
        const response = await stub.fetch(new Request(`https://relation-hop.internal${RELATION_HOP_KEY_PATH}`));

        if (!response.ok) {
            return undefined;
        }

        const body: { key?: unknown } = await response.json();

        if (typeof body.key !== "string" || body.key.length < MIN_KEY_LENGTH) {
            return undefined;
        }

        cache.set(namespace, body.key);

        return body.key;
    } catch {
        return undefined;
    }
};

// eslint-disable-next-line import/prefer-default-export -- named export by repo convention (no default exports)
export { resolveRelationHopKey };
