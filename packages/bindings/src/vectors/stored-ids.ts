import { toBase64Url } from "../../../../shared/base64";

/** Vectorize's ceiling on a vector id, in bytes. */
const MAX_ID_BYTES = 64;

const PREFIX_LENGTH = 12;

/** Maps an app's vector ids to the ones Vectorize stores, for one namespace of one index. */
interface StoredIds {
    /** The app's id for a stored one, or `undefined` when this namespace did not store it. */
    fromStored: (stored: string) => string | undefined;
    /** The stored id, or `undefined` for one too long to have been stored. */
    toStored: (id: string) => string | undefined;
}

const AS_IS: StoredIds = { fromStored: (stored) => stored, toStored: (id) => id };

/**
 * Vectorize keys a vector by id alone, and a namespace only filters queries. Two shards that hold the same row id
 * would share one vector, so on a sharded table's index every id carries a hash of its namespace. A hash, because a
 * shard key can be longer than the id may be; SHA-256, because tenants can often choose their shard key.
 *
 * An id that already starts with its own namespace is stored as it is: `@lunora/ai/rag` builds its chunk ids as
 * `<encodeURIComponent(namespace)>#…`, and no other namespace can. The hash ends in `:`, which that encoding never
 * emits, so a shard key chosen to look like another shard's hash cannot reach its ids.
 */
const createStoredIds = (shardedIndexNames: ReadonlyArray<string> = []): ((indexName: string, namespace: string | undefined) => Promise<StoredIds>) => {
    const sharded = new Set(shardedIndexNames);

    return async (indexName, namespace) => {
        if (namespace === undefined || !sharded.has(indexName)) {
            return AS_IS;
        }

        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(namespace));
        const prefix = `${toBase64Url(new Uint8Array(digest)).slice(0, PREFIX_LENGTH)}:`;
        const ownPrefix = `${encodeURIComponent(namespace)}#`;

        return {
            fromStored: (stored) => {
                if (stored.startsWith(prefix)) {
                    return stored.slice(prefix.length);
                }

                return stored.startsWith(ownPrefix) ? stored : undefined;
            },
            toStored: (id) => {
                const stored = id.startsWith(ownPrefix) ? id : `${prefix}${id}`;

                return new TextEncoder().encode(stored).length > MAX_ID_BYTES ? undefined : stored;
            },
        };
    };
};

/** The stored id of a vector about to be written. Throws for one that does not fit. */
const requireStoredId = ({ toStored }: StoredIds, id: string): string => {
    const stored = toStored(id);

    if (stored === undefined) {
        throw new RangeError(
            `@lunora/bindings/vectors: id "${id}" is too long for a sharded table's index: ${String(MAX_ID_BYTES - PREFIX_LENGTH - 1)} bytes at most, because Vectorize allows ${String(MAX_ID_BYTES)} and the shard takes the rest`,
        );
    }

    return stored;
};

/** `inputs` as Vectorize stores them, each under its own `namespace`. */
const withStoredIds = async <T extends { id: string; namespace?: string }>(
    storedIdsFor: ReturnType<typeof createStoredIds>,
    indexName: string,
    inputs: ReadonlyArray<T>,
): Promise<T[]> =>
    Promise.all(
        inputs.map(async (input) => {
            return { ...input, id: requireStoredId(await storedIdsFor(indexName, input.namespace), input.id) };
        }),
    );

export { createStoredIds, requireStoredId, withStoredIds };
