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
 * `ShardKvListOptions` plus the paging options `DurableObjectStorage.list` has. The contract leaves
 * them out on purpose (Cloudflare's `ShardKvStore` would spend a `limit` on hidden secret records);
 * the Node storage bridge emulates `state.storage`, whose callers pass them, so this store serves them
 * with Cloudflare's meanings. A key it does not know throws rather than being ignored.
 */
interface NodeShardKvListOptions extends ShardKvListOptions {
    /** Only keys below this one. Exclusive, in either direction. */
    end?: string;
    /** At most this many keys, counted from the end the listing starts at. A positive integer. */
    limit?: number;
    /** List in descending key order. `start`, `startAfter` and `end` keep their meaning. */
    reverse?: boolean;
    /** Only keys at or above this one. Not together with `startAfter`. */
    start?: string;
    /** Only keys above this one. Not together with `start`. */
    startAfter?: string;
}

/** A `ShardKvStore` whose `list` also takes the paging options. Keys always come back in key order. */
interface NodeShardKvStore extends ShardKvStore {
    deleteMany: (keys: ReadonlyArray<string>) => Promise<boolean>;
    list: <T = unknown>(options?: NodeShardKvListOptions) => Promise<Map<string, T>>;
    putMany: (entries: Record<string, unknown>) => Promise<void>;
}

interface KvRow {
    key: string;
    value: Buffer;
}

const LIST_OPTION_KEYS = new Set(["end", "limit", "prefix", "reverse", "start", "startAfter"]);

/**
 * A lone surrogate. better-sqlite3 writes one as U+FFFD, so a stored key never holds one: a prefix with
 * a lone surrogate matches only by ending in a high surrogate that a stored astral character completes.
 */
const LONE_SURROGATE = /\p{Cs}/u;

const MAX_CODE_POINT = 0x10_ff_ff;

/**
 * The least string greater than every string starting with well-formed `prefix`, in SQLite's BINARY
 * (UTF-8 byte, so code-point) order: its last code point bumped to the next one. A trailing U+10FFFF
 * cannot be bumped, so it is dropped first; `undefined` when nothing is left, every key from
 * `prefix` on then starting with it.
 */
const prefixUpperBound = (prefix: string): string | undefined => {
    let rest = prefix;

    while (rest.length > 0 && rest.codePointAt(rest.length - 2) === MAX_CODE_POINT) {
        rest = rest.slice(0, -2);
    }

    const last = rest.length >= 2 && (rest.codePointAt(rest.length - 2) ?? 0) > 0xff_ff ? rest.codePointAt(rest.length - 2) : rest.codePointAt(rest.length - 1);

    if (last === undefined) {
        return undefined;
    }

    const width = last > 0xff_ff ? 2 : 1;

    // Code-point order steps over the surrogate block, which no well-formed string holds.
    return rest.slice(0, -width) + String.fromCodePoint(last === 0xd7_ff ? 0xe0_00 : last + 1);
};

/**
 * The key range a prefix covers: `lower` inclusive, `upper` exclusive or open. `undefined` when no
 * stored key can start with the prefix (a lone surrogate anywhere but a trailing high one).
 */
const prefixRange = (prefix: string): { lower?: string; upper?: string } | undefined => {
    if (prefix === "") {
        return {};
    }

    if (!LONE_SURROGATE.test(prefix)) {
        return { lower: prefix, upper: prefixUpperBound(prefix) };
    }

    const lead = prefix.slice(0, -1);
    const high = prefix.codePointAt(prefix.length - 1) ?? 0;

    if (high < 0xd8_00 || high > 0xdb_ff || LONE_SURROGATE.test(lead)) {
        return undefined;
    }

    // The astral characters this high surrogate leads, low surrogates U+DC00 to U+DFFF.
    const lastLed = (high - 0xd8_00) * 0x4_00 + 0x1_00_00 + 0x3_ff;

    return { lower: `${prefix}\uDC00`, upper: prefixUpperBound(`${lead}${String.fromCodePoint(lastLed)}`) };
};

const validateListOptions = (options: NodeShardKvListOptions): void => {
    const unknown = Object.keys(options).filter((key) => !LIST_OPTION_KEYS.has(key));

    if (unknown.length > 0) {
        throw new TypeError(`@lunora/platform-node: list does not support the option(s) ${unknown.join(", ")}`);
    }

    if (options.start !== undefined && options.startAfter !== undefined) {
        throw new TypeError("@lunora/platform-node: list takes start or startAfter, not both");
    }

    const { limit } = options;

    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) {
        throw new RangeError(`@lunora/platform-node: list limit must be a positive integer, got ${String(limit)}`);
    }

    for (const key of ["end", "prefix", "start", "startAfter"] as const) {
        if (options[key] !== undefined && typeof options[key] !== "string") {
            throw new TypeError(`@lunora/platform-node: list ${key} must be a string`);
        }
    }

    if (options.reverse !== undefined && typeof options.reverse !== "boolean") {
        throw new TypeError("@lunora/platform-node: list reverse must be a boolean");
    }
};

/** Build a `ShardKvStore` over a `better-sqlite3` table in the shard's database. */
const createNodeShardKvStore = (database: Database.Database): NodeShardKvStore => {
    database.exec("CREATE TABLE IF NOT EXISTS _lunora_kv (key TEXT PRIMARY KEY, value BLOB NOT NULL)");

    const getStatement = database.prepare<[string], { value: Buffer }>("SELECT value FROM _lunora_kv WHERE key = ?");
    const putStatement = database.prepare<[string, Buffer]>(
        "INSERT INTO _lunora_kv (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    );
    const deleteStatement = database.prepare<[string]>("DELETE FROM _lunora_kv WHERE key = ?");
    // `key` is a TEXT PRIMARY KEY with the default BINARY collation, so every listing walks the primary-key
    // index in UTF-8 byte order, the order Cloudflare documents for `list()`. One statement per bound
    // shape, prepared on first use; a LIMIT of -1 is none.
    const listStatements = new Map<string, Database.Statement<unknown[], KvRow>>();

    const rowsFor = (options: NodeShardKvListOptions): KvRow[] => {
        const range = prefixRange(options.prefix ?? "");

        if (range === undefined) {
            return [];
        }

        const bounds: [string, string][] = [];

        if (range.lower !== undefined) {
            bounds.push([">=", range.lower]);
        }

        if (range.upper !== undefined) {
            bounds.push(["<", range.upper]);
        }

        if (options.start !== undefined) {
            bounds.push([">=", options.start]);
        }

        if (options.startAfter !== undefined) {
            bounds.push([">", options.startAfter]);
        }

        if (options.end !== undefined) {
            bounds.push(["<", options.end]);
        }

        const where = bounds.length === 0 ? "" : ` WHERE ${bounds.map(([operator]) => `key ${operator} ?`).join(" AND ")}`;
        const sql = `SELECT key, value FROM _lunora_kv${where} ORDER BY key ${options.reverse === true ? "DESC" : "ASC"} LIMIT ?`;
        let statement = listStatements.get(sql);

        if (statement === undefined) {
            statement = database.prepare<unknown[], KvRow>(sql);
            listStatements.set(sql, statement);
        }

        return statement.all(...bounds.map(([, value]) => value), options.limit ?? -1);
    };

    return {
        // eslint-disable-next-line @typescript-eslint/require-await -- synchronous SQLite behind an async contract
        delete: async (key) => deleteStatement.run(key).changes > 0,
        // eslint-disable-next-line @typescript-eslint/require-await -- synchronous SQLite behind an async contract
        deleteMany: async (keys) =>
            database.transaction((batch: ReadonlyArray<string>) => {
                let changed = false;

                for (const key of batch) {
                    if (deleteStatement.run(key).changes > 0) {
                        changed = true;
                    }
                }

                return changed;
            })(keys),
        // eslint-disable-next-line @typescript-eslint/require-await -- see `delete`
        get: async <T = unknown>(key: string): Promise<T | undefined> => {
            const row = getStatement.get(key);

            return row === undefined ? undefined : (deserialize(row.value) as T);
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- see `delete`
        list: async <T = unknown>(options: NodeShardKvListOptions = {}): Promise<Map<string, T>> => {
            validateListOptions(options);

            return new Map(rowsFor(options).map((row) => [row.key, deserialize(row.value) as T]));
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- synchronous SQLite behind an async contract
        put: async (key, value) => {
            putStatement.run(key, serialize(value));
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- synchronous SQLite behind an async contract
        putMany: async (entries) => {
            database.transaction((batch: Record<string, unknown>) => {
                for (const [key, value] of Object.entries(batch)) {
                    putStatement.run(key, serialize(value));
                }
            })(entries);
        },
    };
};

export type { NodeShardKvListOptions, NodeShardKvStore };
export { createNodeShardKvStore };
