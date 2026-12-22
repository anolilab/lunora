import { LunoraError } from "@lunora/errors";

/**
 * The optional `shardKey` of an MCP `arguments` bag, or `undefined` for the default shard.
 *
 * A value of the wrong type is refused, not dropped. `undefined` selects the DEFAULT shard, so
 * dropping `shardKey: 42` would answer a read from the wrong partition and land a write there.
 */
const readShardKey = (input: Record<string, unknown>): string | undefined => {
    const { shardKey } = input;

    // Some clients send `null` for an optional they omit, and an empty string would name a different
    // shard than the unsharded default the caller means.
    if (shardKey === undefined || shardKey === null || shardKey === "") {
        return undefined;
    }

    if (typeof shardKey !== "string") {
        throw new LunoraError(
            "BAD_REQUEST",
            `"shardKey" must be a string when given, got ${Array.isArray(shardKey) ? "an array" : `a value of type ${typeof shardKey}`}`,
        );
    }

    return shardKey;
};

export default readShardKey;
