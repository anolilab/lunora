/**
 * Node adapter: a `better-sqlite3`-backed table satisfying the provider-neutral
 * `@lunora/platform` `ShardKvStore` contract.
 *
 * `ShardKvStore.put`'s docstring says "the value must be structured-clonable;
 * hosts serialize it durably" — it does not pin a wire format. Cloudflare's
 * `state.storage` serializes with the platform's own structured-clone
 * implementation, which round-trips `Date`, `Map`, `Set`, `RegExp`, typed
 * arrays, and more. The reference host (an in-memory `Map`) gets the same
 * fidelity for free by calling Node's built-in `structuredClone` on write. A
 * real SQLite-backed store has no such shortcut: the value has to survive as
 * raw bytes. Two candidates were available:
 *
 * - `JSON.stringify` — round-trips plain objects/arrays/strings/numbers/
 * booleans/null, and silently mangles or drops everything else (`Date`
 * becomes a string with no way back, `Map`/`Set`/`undefined` vanish,
 * `Infinity`/`NaN` become `null`).
 * - `node:v8`'s `serialize`/`deserialize` — uses the same structured-clone
 * algorithm V8 uses for `postMessage` and (on Node) `structuredClone`
 * itself, so it round-trips `Date`, `Map`, `Set`, `RegExp`, and typed arrays
 * as a `Buffer` that a SQLite `BLOB` column stores natively.
 *
 * This host uses `node:v8` — genuinely closer to Cloudflare's fidelity than
 * `JSON.stringify` would be — but it is still a DIFFERENT serializer than
 * either Cloudflare or the reference host use, and `v8.serialize` is
 * explicitly documented by Node as **not** a stable, cross-version wire
 * format: a value written by one Node/V8 version is not guaranteed to
 * `deserialize` on another. That is a real persistence-semantics divergence
 * the contract does not pin down anywhere — see the findings log.
 */

import { deserialize, serialize } from "node:v8";

import type { ShardKvListOptions, ShardKvStore } from "@lunora/platform";
import type Database from "better-sqlite3";

/**
 * `ShardKvListOptions` plus the page `limit` `DurableObjectStorage.list` has. The contract leaves
 * `limit` out on purpose (Cloudflare's `ShardKvStore` would spend it on hidden secret records); the
 * Node storage bridge emulates `state.storage`, whose callers pass it, so this store serves it.
 */
interface NodeShardKvListOptions extends ShardKvListOptions {
    /** At most this many keys, the lowest first. A positive integer. */
    limit?: number;
}

/** A `ShardKvStore` whose `list` also takes a page `limit`. Keys always come back in key order. */
interface NodeShardKvStore extends ShardKvStore {
    list: <T = unknown>(options?: NodeShardKvListOptions) => Promise<Map<string, T>>;
}

interface KvRow {
    key: string;
    value: Buffer;
}

/**
 * A lone surrogate. better-sqlite3 writes one as U+FFFD, so a stored key never holds one: a prefix with
 * a lone surrogate matches only by ending in a high surrogate that a stored astral character completes.
 */
const LONE_SURROGATE = /\p{Cs}/u;

/**
 * The least string greater than every string starting with `prefix`, in SQLite's BINARY (UTF-8 byte)
 * order: the prefix with its last code unit incremented. `undefined` when that unit cannot be bumped
 * without leaving well-formed UTF-16 (a surrogate, U+D7FF, U+FFFF) or the prefix is empty.
 */
const prefixUpperBound = (prefix: string): string | undefined => {
    const last = prefix.codePointAt(prefix.length - 1);

    if (last === undefined || last === 0xff_ff || (last >= 0xd7_ff && last <= 0xdf_ff)) {
        return undefined;
    }

    return prefix.slice(0, -1) + String.fromCodePoint(last + 1);
};

/** Build a `ShardKvStore` over a `better-sqlite3` table in the shard's database. */
const createNodeShardKvStore = (database: Database.Database): NodeShardKvStore => {
    database.exec("CREATE TABLE IF NOT EXISTS _lunora_kv (key TEXT PRIMARY KEY, value BLOB NOT NULL)");

    const getStatement = database.prepare<[string], { value: Buffer }>("SELECT value FROM _lunora_kv WHERE key = ?");
    const putStatement = database.prepare<[string, Buffer]>(
        "INSERT INTO _lunora_kv (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    );
    const deleteStatement = database.prepare<[string]>("DELETE FROM _lunora_kv WHERE key = ?");
    // `key` is a TEXT PRIMARY KEY with the default BINARY collation, so both statements walk the primary-key
    // index in UTF-8 byte order, which is code-point order and the order Cloudflare lists in. A LIMIT of -1 is none.
    const rangeStatement = database.prepare<[string, string, number], KvRow>(
        "SELECT key, value FROM _lunora_kv WHERE key >= ? AND key < ? ORDER BY key LIMIT ?",
    );
    const fromStatement = database.prepare<[string, number], KvRow>("SELECT key, value FROM _lunora_kv WHERE key >= ? ORDER BY key LIMIT ?");
    // Every key under a prefix sorts in one contiguous run starting at `from`, so rows from
    // `key >= from` stop matching once and never match again.
    const walkRun = (from: string, prefix: string, limit: number): KvRow[] => {
        const run: KvRow[] = [];

        for (const row of fromStatement.iterate(from, limit)) {
            if (!row.key.startsWith(prefix)) {
                break;
            }

            run.push(row);
        }

        return run;
    };

    // The keys completing a trailing high surrogate are the astral characters it leads: from its first
    // (low surrogate U+DC00) up to the next high surrogate's first.
    const rowsUnderLoneSurrogate = (prefix: string, limit: number): KvRow[] => {
        const lead = prefix.slice(0, -1);
        const high = prefix.codePointAt(prefix.length - 1) ?? 0;

        if (high < 0xd8_00 || high > 0xdb_ff || LONE_SURROGATE.test(lead)) {
            return [];
        }

        const lower = `${prefix}\uDC00`;

        return high === 0xdb_ff ? walkRun(lower, prefix, limit) : rangeStatement.all(lower, `${lead}${String.fromCodePoint(high + 1)}\uDC00`, limit);
    };

    const rowsUnder = (prefix: string, limit: number): KvRow[] => {
        if (prefix === "") {
            return fromStatement.all("", limit);
        }

        if (LONE_SURROGATE.test(prefix)) {
            return rowsUnderLoneSurrogate(prefix, limit);
        }

        const upper = prefixUpperBound(prefix);

        return upper === undefined ? walkRun(prefix, prefix, limit) : rangeStatement.all(prefix, upper, limit);
    };

    return {
        // eslint-disable-next-line @typescript-eslint/require-await -- the contract's delete is async so a real host can await I/O; this one is synchronous SQLite
        delete: async (key) => {
            const result = deleteStatement.run(key);

            return result.changes > 0;
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- see `delete`
        get: async <T = unknown>(key: string): Promise<T | undefined> => {
            const row = getStatement.get(key);

            return row === undefined ? undefined : (deserialize(row.value) as T);
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- see `delete`
        list: async <T = unknown>(options?: NodeShardKvListOptions): Promise<Map<string, T>> => {
            const limit = options?.limit;

            if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) {
                throw new RangeError(`@lunora/platform-node: list limit must be a positive integer, got ${String(limit)}`);
            }

            const result = new Map<string, T>();

            for (const row of rowsUnder(options?.prefix ?? "", limit ?? -1)) {
                if (result.size === limit) {
                    break;
                }

                result.set(row.key, deserialize(row.value) as T);
            }

            return result;
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- see `delete`
        put: async (key, value) => {
            putStatement.run(key, serialize(value));
        },
    };
};

export type { NodeShardKvListOptions, NodeShardKvStore };
export { createNodeShardKvStore };
