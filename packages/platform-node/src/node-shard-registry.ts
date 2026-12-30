/**
 * Node adapter: an in-process registry that both *resolves* shard keys and
 * hosts* the shards behind them, satisfying the provider-neutral
 * `@lunora/platform` `ShardDirectory` contract.
 *
 * # What a shard is here
 *
 * One shard key ⇒ one {@link NodeShard}: its own `better-sqlite3` database, its
 * own `ShardHost` (single-writer gate, local SQL, transactions, durable
 * alarms), its own `ShardKvStore`, and its own socket registry. Shards are
 * created lazily on first resolution and cached, so resolving a key twice hands
 * back the same live shard rather than reopening its database.
 *
 * Cloudflare gets this from `DurableObjectNamespace`: `idFromName` is
 * deterministic placement and the runtime materializes the object. A Node
 * process has no placement to do — there is one process — so the whole job is
 * the `Map` below plus the per-shard composition.
 *
 * # Durability of the key set
 *
 * `listShardKeys` is what the query coordinator asks before fanning out, and a
 * key set that lived only in memory would be empty on every boot: after a
 * restart, a fan-out would silently query *no* shards and return an empty
 * result that looks like "no matching rows". So when shards are file-backed the
 * registry seeds its key set from the files already on disk — the same
 * re-arm-on-construction principle the alarm and scheduler hosts follow.
 *
 * `jurisdiction` is deliberately **absent**: a single process cannot restrict
 * placement, and the contract requires callers to fail closed when the method
 * is missing rather than be handed a directory that silently ignores the
 * request.
 */

import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { LunoraError } from "@lunora/errors";
import type { DirectShardDirectory, ShardHost, ShardRequestTarget, ShardStub, SocketHost } from "@lunora/platform";

import Database from "#sqlite";

import type { DrainOptions, DrainResult } from "./drain-deadline";
import { settlesBefore, startDrainDeadline } from "./drain-deadline";
import type { SqliteDatabase } from "./drivers/sqlite-types";
import type { NodeShardKvStore } from "./node-kv-store";
import { createNodeShardKvStore } from "./node-kv-store";
import { createNodeShardHost } from "./node-shard-host";
import type { NodeSocketHost } from "./node-socket-host";
import { createNodeSocketHost } from "./node-socket-host";
import { requestFor } from "./shard-request";

/**
 * Extension used for a file-backed shard's database. Exported for `createNodePlatform`'s mail-path
 * check, which refuses a file the registry would open as a shard; not part of the package index.
 */
const SHARD_FILE_SUFFIX = ".sqlite3";

/**
 * Encode a shard key into a filesystem-safe basename.
 *
 * Percent-encoding everything outside `[a-z0-9._-]` keeps simple keys readable
 * in a directory listing (`tenant-42.sqlite3`) while staying reversible and
 * safe for keys carrying `/`, `:` or spaces — all legal in a shard key, none
 * safe in a path segment.
 *
 * **Uppercase is escaped too**, which is the whole reason the class is not
 * `[^\w.-]`: APFS and NTFS both default to case-INSENSITIVE, so a
 * case-preserving encoding maps `Tenant` and `tenant` onto one file. Two
 * tenants would then get two `NodeShard` objects over two connections to the
 * same database and read each other's rows, with nothing throwing anywhere —
 * and `readdirSync` would yield one basename, so the fan-out key set would
 * silently hold one of the two keys. `node-r2-bucket`'s `ESCAPED_IN_SEGMENT`
 * escapes `A-Z` for exactly this reason.
 *
 * The escaped form cannot re-introduce the collision: hex digits are always
 * emitted uppercase and `%` is itself escaped, so every `%` in the output opens
 * an escape and two outputs that fold to the same string are identical.
 *
 * A database file written by an earlier build under the case-preserving
 * encoding no longer round-trips through this encoding, and the registry
 * refuses to boot over it — see {@link shardKeyForFile}. There is no
 * compatibility path here, because reading the old name back is exactly the
 * collision this encoding exists to prevent.
 *
 * Each disallowed code point is escaped as its **UTF-8 byte sequence** — one
 * `%XX` per byte, uppercase — because `decodeURIComponent` (which
 * `decodeShardKey` uses) only understands valid UTF-8 percent-escapes.
 * Escaping the Unicode code point instead (`é` → `%E9`) corrupts every key
 * whose character is not ASCII into an unparseable basename on the next
 * restart.
 */
const encodeShardKey = (key: string): string =>
    key.replaceAll(/[^\da-z._-]/gu, (character) =>
        [...Buffer.from(character, "utf8")].map((byte) => `%${byte.toString(16).padStart(2, "0").toUpperCase()}`).join(""),
    );

/** Inverse of {@link encodeShardKey}. */
const decodeShardKey = (basename: string): string => decodeURIComponent(basename);

/**
 * The shard key a database file on disk stands for — or a hard failure.
 *
 * A basename only names a key if it *round-trips*: `encodeShardKey` of what it
 * decodes to must be the basename again. `Tenant.sqlite3`, written before
 * uppercase was escaped, decodes to `Tenant` and so joins the seeded key set —
 * but `shardFor("Tenant")` opens `%54enant.sqlite3`, a brand-new empty
 * database. `listShardKeys()` then reports a key whose every fan-out leg reads
 * zero rows and reports success, over a database still sitting in the same
 * directory. A migration or an export gets a clean report and no data.
 *
 * So this throws rather than skipping the file. Skipping is the same silent
 * emptiness one step removed: the key vanishes from the fan-out set and the
 * queries still succeed over nothing. A boot that names the file, the key, and
 * the exact `mv` costs one restart; the alternative costs an operator their
 * data with no signal at all.
 */
const shardKeyForFile = (directory: string, entry: string): string => {
    const basename = entry.slice(0, -SHARD_FILE_SUFFIX.length);
    const path = join(directory, entry);
    let key: string;

    try {
        key = decodeShardKey(basename);
    } catch {
        throw new LunoraError(
            "SHARD_UNAVAILABLE",
            `@lunora/platform-node: shard database "${path}" has a basename that is not valid percent-encoding, so the shard key it holds cannot be recovered. Rename or remove the file.`,
        );
    }

    const expected = `${encodeShardKey(key)}${SHARD_FILE_SUFFIX}`;

    if (expected !== entry) {
        throw new LunoraError(
            "SHARD_UNAVAILABLE",
            `@lunora/platform-node: shard database "${path}" was written under an older shard-key encoding. It decodes to shard key "${key}", which this build stores as "${expected}" — so the key would be listed for fan-out while every read opened a new, empty database. Rename it: mv "${path}" "${join(directory, expected)}"`,
        );
    }

    return key;
};

/**
 * Whether the shard file at `path` holds a persisted alarm, read through a short read-only connection so a shard without one is
 * not opened. A file that cannot be read is reported and treated as holding one: opening it lets the host deal with it, while
 * skipping it would lose its alarm without a trace.
 */
const hasPersistedAlarm = (path: string, key: string): boolean => {
    let database: SqliteDatabase | undefined;

    try {
        database = new Database(path, { fileMustExist: true, readonly: true });

        return database.prepare("SELECT 1 FROM _lunora_alarm LIMIT 1").get() !== undefined;
    } catch (error: unknown) {
        // eslint-disable-next-line no-console -- the shard is opened anyway; this records why its alarm could not be checked
        console.error("[@lunora/platform-node] could not check shard %s for a persisted alarm, so it is opened to re-arm any", key, error);

        return true;
    } finally {
        database?.close();
    }
};

/** What one shard still has running when a drain looks. */
interface ShardWorkCounts {
    alarms: number;
    background: number;
    closing: boolean;
    requests: number;
}

const countOf = (amount: number, one: string, many: string): string => {
    if (amount === 0) {
        return "";
    }

    return `${String(amount)} ${amount === 1 ? one : many}`;
};

/** `shard <key>: 1 request in flight, 2 waitUntil tasks`: counts only, never a request or payload. */
const describeShardWork = (key: string, pending: ShardWorkCounts): string => {
    const parts = [
        countOf(pending.requests, "request in flight", "requests in flight"),
        countOf(pending.alarms, "alarm running", "alarms running"),
        countOf(pending.background, "waitUntil task", "waitUntil tasks"),
        pending.closing ? "a socket close handler running" : "",
    ].filter((part) => part !== "");

    return `shard ${key}: ${parts.join(", ")}`;
};

/**
 * How many shards a file-backed registry keeps open before it closes idle ones, unless `maxOpenShards` says otherwise. Each
 * open shard holds a SQLite connection (three descriptors with its WAL sidecars) and its page cache, so a host touching
 * thousands of tenants would otherwise run into the descriptor limit.
 */
const DEFAULT_MAX_OPEN_SHARDS = 256;

/**
 * How many of the least recently used shards one pass examines. A shard found busy is moved to the recent end, as if used,
 * so the next pass looks at different ones: the look stays bounded per open while busy shards cannot pin the old end.
 */
const IDLE_SCAN_LIMIT = 32;

/** How often a registry above the cap looks for shards that went idle without a request to trigger a pass. */
const IDLE_SWEEP_MS = 5000;

/** A shard the registry holds open, with the handles its close and drain use. */
interface LiveShard {
    alarmsSettled: () => Promise<unknown> | undefined;
    /** Run before every dispose attempt, so a retried dispose flushes again. */
    beforeClose: (() => void)[];
    dispose: () => void;
    drain: () => Promise<void> | undefined;
    drainHost: () => Promise<void>;
    /** Asked before an idle close; any answering true (or throwing) keeps the shard open. */
    keepOpen: (() => boolean)[];
    pendingAlarms: () => number;
    pendingBackground: () => number;
    shard: NodeShard;
    suspendAlarms: () => void;
    takeFailures: () => string[];
}

/** The contracts scoped to one shard key. */
export interface NodeShard {
    /**
     * Register a synchronous callback run immediately before this shard's database is closed, on every close path, forced
     * or not: the place for a Durable Object instance to write what it buffers in memory. A callback that throws is logged
     * and the shard is still closed. If the close itself fails and the shard stays live, the callbacks run again on the retry.
     */
    beforeClose: (flush: () => void) => void;

    /**
     * Inbound socket events for this shard's registry. Bind the shard that owns
     * the sockets here, so a frame or close reaches its `webSocketMessage` and
     * `webSocketClose`. See `bindShardSockets`.
     */
    inbound: Pick<NodeSocketHost, "onClose" | "onMessage">;

    /**
     * Register a synchronous check asked before the registry closes this shard for being idle: answering `true` keeps it
     * open. The place for a Durable Object instance holding state in memory between requests (an open response stream) to say
     * so. A check that throws counts as `true` and is logged once for the shard. The Durable Object factory registers one that
     * keeps the shard open unless the instance implements `hasUnfinishedWork` and it answers false, so a class must implement it
     * to take part in idle closing.
     */
    keepOpen: (check: () => boolean) => void;
    /** Durable key-value storage on this shard's database. */
    kv: NodeShardKvStore;
    /** Single-writer execution, local SQL, transactions, durable alarms. */
    shard: ShardHost;
    /** The key this shard serves. */
    shardKey: string;
    /** This shard's socket registry, with SQLite-persisted attachments. */
    sockets: SocketHost;
}

/** Options for {@link createNodeShardRegistry}. */
export interface NodeShardRegistryOptions {
    /**
     * Directory to hold one SQLite file per shard. Omit for in-memory shards,
     * which is right for tests and wrong for anything that must survive a
     * restart — an in-memory registry also has no files to seed its key set
     * from, so its fan-out set is empty until each shard is touched again.
     */
    directory?: string;

    /**
     * How many file-backed shards may stay open before idle ones are closed, least recently used first (default 256). A target,
     * not a hard limit: busy shards keep the registry above it, and later passes close them once idle. Applies per registry,
     * so per Durable Object binding. An in-memory registry ignores it: closing one of its shards would destroy its
     * data. A positive safe integer; anything else throws at construction.
     */
    maxOpenShards?: number;

    /** Called when a shard's durable alarm comes due. */
    onAlarm?: (shard: NodeShard) => Promise<void> | void;

    /**
     * The app's per-shard request handler — the Node equivalent of
     * `ShardDO.fetch`. This is what a resolved stub dispatches to, and what the
     * query coordinator reaches on every fan-out leg.
     *
     * Omitted, a resolved stub answers with the shard key. That is not a
     * placeholder for convenience: it is the exact behaviour the TCK's
     * directory legs assert (same key ⇒ same body, and a stub is dispatchable),
     * so the conformance run exercises this registry rather than a second
     * implementation kept alive just for tests.
     */
    onFetch?: ((request: Request, shard: NodeShard) => Promise<Response> | Response) & ShardRequestTarget;

    /**
     * The stub of a shard that lives in another thread, or `undefined` for one that lives here. Its requests then go there, and
     * this registry refuses to open it: two registries holding one shard would each miss the other's writes. Every registry on
     * one `directory` must give the same answer for a key, for as long as it is open. Needs a `directory`, which is how one
     * thread learns of the shards the others created.
     */
    remote?: (key: string) => ShardStub | undefined;
}

/** An in-process shard registry: placement, hosting, and the fan-out key set. */
export interface NodeShardRegistry {
    /**
     * Dispose every live shard, and refuse new work from then on: `shardFor`, a stub's `fetch` and `rearmPersistedAlarms`
     * throw once this is called, so nothing reopens a shard. Safe to call more than once. A shard that a request or a socket
     * close handler is still using is disposed once that work settles, unless `force` is set: then it is disposed now and
     * named in a log line. A shard whose dispose fails stays live; a failure after close() returned is logged and reported by
     * the next `drain()`, and the next `close()` retries it. A shutdown passes `force` after its drain has finished or
     * reached its deadline, so work that never settles cannot keep a database open at exit.
     */
    close: (options?: { force?: boolean }) => void;
    /** The `ShardDirectory` to hand the runtime. */
    directory: DirectShardDirectory;

    /**
     * Wait until every shard is idle: no `onFetch` or `onAlarm` call in flight (a cron or scheduled job's delivery is one), no
     * promise handed to a shard's `waitUntil` pending, and no socket close handler still running, across every live shard,
     * including one opened while draining. Work that starts more work is waited for too. Bounded by `timeoutMs` (30 s by
     * default); resolves with what was still running when it passed, which it also logs. A graceful shutdown awaits this, then
     * calls {@link NodeShardRegistry.close}; `close()` alone does not wait for any of it.
     */
    drain: (options?: DrainOptions) => Promise<DrainResult>;

    /**
     * Whether every shard is idle right now (nothing a {@link NodeShardRegistry.drain} would wait for). Synchronous, so a caller
     * that drained several things can confirm all of them are still idle at one instant before it closes anything.
     */
    idle: () => boolean;

    /**
     * Every shard key this registry knows about — the set `@lunora/runtime`'s
     * query coordinator fans out over.
     *
     * The `table` argument is accepted and ignored, which is a real
     * approximation worth stating: Cloudflare's dynamic registry tracks which
     * shard keys hold rows for which table, while this one knows only that a
     * shard exists. Answering with every shard is a *superset*, so results stay
     * correct — a shard holding no rows for the table contributes none — at the
     * cost of visiting shards that had nothing to say.
     */
    listShardKeys: (table?: string) => ReadonlyArray<string>;

    /** What is running right now, one label per shard with its counts, as a drain that timed out would report it. */
    pending: () => string[];

    /**
     * Open every stored shard that has a persisted alarm, so the alarm is re-armed now rather than when something next sends
     * that shard a request: after a restart an alarm would otherwise never fire on a shard nobody calls. Shards without one stay
     * closed. Returns the keys it opened. A process serving the registry calls this once, before it takes traffic.
     */
    rearmPersistedAlarms: () => string[];
    /** Materialize (or reuse) the shard serving `key`. */
    shardFor: (key: string) => NodeShard;

    /**
     * Stop arming and claiming alarms on every shard, including one opened afterwards, leaving each durable row to re-arm after
     * a restart. A shutdown calls it before draining, so no alarm starts after the drain checked for running work. One-way;
     * `close()` does it too.
     */
    suspendAlarms: () => void;
}

/** Build the in-process shard registry. */
export const createNodeShardRegistry = (options: NodeShardRegistryOptions = {}): NodeShardRegistry => {
    const { maxOpenShards = DEFAULT_MAX_OPEN_SHARDS } = options;

    if (!Number.isSafeInteger(maxOpenShards) || maxOpenShards < 1) {
        throw new Error(`@lunora/platform-node: maxOpenShards must be a positive whole number, and it is ${String(maxOpenShards)}`);
    }

    if (options.remote !== undefined && options.directory === undefined) {
        throw new Error("@lunora/platform-node: a shard registry with `remote` shards needs a `directory`, which the other threads share");
    }

    /** Open shards, least recently used first: a use re-inserts the key, so insertion order is recency order. */
    const live = new Map<string, LiveShard>();

    /**
     * `open` until close(); `closing` while a shard waits for the work using it; `closed` once every shard is disposed. Anything
     * but `open` refuses new work: a request after close() would otherwise reopen a shard, or get one about to be disposed.
     */
    let state: "closed" | "closing" | "open" = "open";
    /** Set by suspendAlarms() or close(): a shard opened from then on starts with its alarms suspended too. */
    let alarmsSuspended = false;

    const suspendAllAlarms = (): void => {
        alarmsSuspended = true;

        for (const entry of live.values()) {
            entry.suspendAlarms();
        }
    };

    const refuseUnlessOpen = (): void => {
        if (state !== "open") {
            throw new Error(`@lunora/platform-node: the shard registry is ${state}, so it opens no shard and takes no request`);
        }
    };

    /** Mark a live shard as just used by moving it to the recent end. */
    const touch = (key: string): void => {
        const entry = live.get(key);

        if (entry !== undefined) {
            live.delete(key);
            live.set(key, entry);
        }
    };

    /**
     * `onFetch` calls still running, by shard key, so {@link NodeShardRegistry.drain} can wait for them and say what it cut off,
     * and a close reads one shard's without scanning the rest. Never the request itself: its URL or body can carry a secret.
     * Alarms are tracked by their host, through the retry.
     */
    const inFlight = new Map<string, Set<Promise<unknown>>>();

    /**
     * Keys known to exist, whether or not their shard is currently live.
     *
     * Separate from `live` because the two answer different questions: `live`
     * is "what is open right now", this is "what exists" — and a fan-out must
     * be driven by the second, or a shard that has not been touched since boot
     * drops out of the result set.
     */
    const known = new Set<string>();
    /** Shards an unforced close() left to dispose once their socket close handler settles. */
    const deferredClose = new Set<string>();
    /** Deferred disposals that failed, held for the next drain() to report. */
    const lateCloseFailures: string[] = [];

    const readStoredKeys = (directory: string): void => {
        for (const entry of readdirSync(directory)) {
            if (entry.endsWith(SHARD_FILE_SUFFIX)) {
                known.add(shardKeyForFile(directory, entry));
            }
        }
    };

    if (options.directory !== undefined) {
        mkdirSync(options.directory, { recursive: true });
        readStoredKeys(options.directory);
    }

    /** Run a shard's beforeClose callbacks, so an instance writes what it buffers while the database is still open. */
    const runBeforeClose = (key: string, entry: LiveShard): void => {
        for (const flush of entry.beforeClose) {
            // One failing flush loses only what it buffered: the database must still close, and the other callbacks still run.
            try {
                flush();
            } catch (error: unknown) {
                // eslint-disable-next-line no-console -- the shard closes anyway; this records what it could not write first
                console.error("[@lunora/platform-node] shard %s failed to flush before closing", key, error);
            }
        }
    };

    /**
     * Close one shard's database, its beforeClose callbacks already run. A shard whose dispose throws stays live, so a later
     * pass or close() tries it again; returns the error.
     */
    const closeFlushedEntry = (key: string, entry: LiveShard): unknown => {
        try {
            entry.dispose();
        } catch (error: unknown) {
            return error ?? new Error(`shard ${key} failed to close`);
        }

        live.delete(key);

        return undefined;
    };

    /**
     * Dispose one shard: run its beforeClose callbacks, then close it. Used by close() and the deferred dispose, which close
     * even if a callback started new work: a shutdown must not wait on work its own flush began.
     */
    const disposeEntry = (key: string, entry: LiveShard): unknown => {
        runBeforeClose(key, entry);

        return closeFlushedEntry(key, entry);
    };

    /** Shards whose keepOpen check has thrown, so a broken check is logged once rather than on every pass. */
    const keepOpenFailureLogged = new WeakSet<LiveShard>();

    /** Whether any keepOpen check registered for the shard asks to keep it open; a check that throws does. */
    const keptOpen = (key: string, entry: LiveShard): boolean =>
        entry.keepOpen.some((check) => {
            try {
                return check();
            } catch (error: unknown) {
                if (!keepOpenFailureLogged.has(entry)) {
                    keepOpenFailureLogged.add(entry);
                    // eslint-disable-next-line no-console -- the shard is kept open for it; this records why it never idles
                    console.error("[@lunora/platform-node] a keepOpen check for shard %s threw, so the shard is kept open", key, error);
                }

                return true;
            }
        });

    /**
     * Whether closing the shard now loses nothing: no request, alarm delivery, waitUntil task or socket close handler running,
     * no accepted socket, no armed alarm (an in-process timer a close would drop until something reopened the shard), no
     * deferred close pending, and no keepOpen check objecting. The Node host answers `alarms.get()` synchronously; anything
     * else (a promise) counts as armed.
     */
    const isIdle = (key: string, entry: LiveShard): boolean =>
        !inFlight.has(key) &&
        !deferredClose.has(key) &&
        entry.pendingAlarms() === 0 &&
        entry.pendingBackground() === 0 &&
        entry.drain() === undefined &&
        entry.shard.sockets.getSockets().length === 0 &&
        entry.shard.shard.alarms.get() === null &&
        !keptOpen(key, entry);

    /** True when a pass could close something: file-backed, open, and above the cap. */
    const overCap = (): boolean => options.directory !== undefined && state === "open" && live.size > maxOpenShards;

    /**
     * Close idle shards, least recently used first, until no more than the cap are open. Busy ones are left open, so the
     * registry may stay above the cap; it never refuses to open a shard. An in-memory registry never closes one, since that
     * would destroy its data.
     */
    const trimIdleShards = (opened?: string): void => {
        if (!overCap()) {
            return;
        }

        const candidates: [string, LiveShard][] = [];

        for (const candidate of live) {
            if (candidates.length >= IDLE_SCAN_LIMIT) {
                break;
            }

            if (candidate[0] !== opened) {
                candidates.push(candidate);
            }
        }

        for (const [key, entry] of candidates) {
            if (live.size <= maxOpenShards) {
                return;
            }

            if (!isIdle(key, entry)) {
                touch(key);

                continue;
            }

            runBeforeClose(key, entry);

            // A flush can start work of its own (a retried request-log row starts a subscription refresh through waitUntil),
            // and closing now would run it on a closed database. Unlike close(), an idle close can wait for a later pass.
            if (!isIdle(key, entry)) {
                touch(key);

                continue;
            }

            const error = closeFlushedEntry(key, entry);

            if (error !== undefined) {
                // Left live, as a failed close() leaves it; a later pass or close() tries it again.
                // eslint-disable-next-line no-console -- an idle close has no caller to report to
                console.error("[@lunora/platform-node] idle shard %s failed to close", key, error);
                touch(key);
            }
        }
    };

    /**
     * Shards also go idle with no request to notice it (a `waitUntil` task or alarm delivery finishing, a socket closing, a
     * stream ending), and idle ones can sit behind more busy ones than one pass looks at. While above the cap, a timer runs the
     * same bounded pass every {@link IDLE_SWEEP_MS}; it exists only then, and is unref'd so it never holds the process open.
     */
    let sweepTimer: ReturnType<typeof setInterval> | undefined;

    const stopSweep = (): void => {
        if (sweepTimer !== undefined) {
            clearInterval(sweepTimer);
            sweepTimer = undefined;
        }
    };

    /**
     * Set while a pass runs. A beforeClose flush can open a shard, and a pass nested inside the flush would flush the same
     * candidate again and close the shard whose own shardFor started the outer pass before that call returned. A nested request
     * only asks for one more pass, run once this one finishes; the sweep timer covers whatever that pass leaves.
     */
    let trimming = false;
    let trimAgain = false;

    const closeIdleShards = (opened?: string): void => {
        if (trimming) {
            trimAgain = true;

            return;
        }

        trimming = true;

        try {
            trimIdleShards(opened);

            if (trimAgain) {
                trimAgain = false;
                trimIdleShards(opened);
            }
        } finally {
            trimming = false;
            trimAgain = false;
        }

        if (!overCap()) {
            stopSweep();

            return;
        }

        if (sweepTimer === undefined) {
            sweepTimer = setInterval(() => {
                closeIdleShards();
            }, IDLE_SWEEP_MS);
            sweepTimer.unref();
        }
    };

    const track = async <T>(shardKey: string, work: () => Promise<T> | T): Promise<T> => {
        const running = Promise.resolve().then(work);
        // Tracking only: the caller still receives `running` and its rejection.
        const settled = running.then(
            () => undefined,
            () => undefined,
        );
        let calls = inFlight.get(shardKey);

        if (calls === undefined) {
            calls = new Set();
            inFlight.set(shardKey, calls);
        }

        calls.add(settled);

        settled
            .finally(() => {
                calls.delete(settled);

                if (calls.size === 0 && inFlight.get(shardKey) === calls) {
                    inFlight.delete(shardKey);
                }

                touch(shardKey);

                // A burst that left shards open past the cap because they were busy is trimmed as they settle, not only when a
                // new key opens. The size check keeps the common case free. Closing this very shard here is safe: its in-flight
                // entry is gone, `onFetch` has returned, and a response body still streaming is what keepOpen checks report.
                if (live.size > maxOpenShards) {
                    closeIdleShards();
                }
            })
            .catch(() => undefined);

        return running;
    };

    const shardFor = (key: string): NodeShard => {
        refuseUnlessOpen();

        const existing = live.get(key);

        if (existing !== undefined) {
            touch(key);

            return existing.shard;
        }

        if (options.remote?.(key) !== undefined) {
            throw new Error(`@lunora/platform-node: shard ${key} lives in another thread, so this one does not open it`);
        }

        const path = options.directory === undefined ? undefined : join(options.directory, `${encodeShardKey(key)}${SHARD_FILE_SUFFIX}`);

        // Built in two steps because the alarm hook needs the shard it belongs
        // to, and the shard does not exist until the host that carries the hook
        // is constructed. The closure reads `shard` lazily, by which time the
        // assignment below has run.
        let shard: NodeShard;

        const {
            alarmsSettled,
            database,
            dispose: disposeHost,
            drain: drainHost,
            host,
            pendingAlarms,
            pendingBackground,
            suspendAlarms,
            takeFailures,
        } = createNodeShardHost({
            // The host tracks each alarm delivery through its retry write, which a wrapper here would settle before.
            onAlarm: () => options.onAlarm?.(shard),
            path,
            shardKey: key,
        });

        let socketHost: ReturnType<typeof createNodeSocketHost>;
        const beforeClose: (() => void)[] = [];
        const keepOpen: (() => boolean)[] = [];

        // The host opened the database; a later step that fails must release it, or every retried open leaks a handle.
        try {
            socketHost = createNodeSocketHost(database);

            shard = {
                beforeClose: (flush) => {
                    beforeClose.push(flush);
                },
                inbound: socketHost,
                keepOpen: (check) => {
                    keepOpen.push(check);
                },
                kv: createNodeShardKvStore(database),
                shard: host,
                shardKey: key,
                sockets: socketHost.socket,
            };
        } catch (error: unknown) {
            disposeHost();

            throw error;
        }

        live.set(key, {
            alarmsSettled,
            beforeClose,
            dispose: disposeHost,
            drain: socketHost.drain,
            drainHost,
            keepOpen,
            pendingAlarms,
            pendingBackground,
            shard,
            suspendAlarms,
            takeFailures,
        });
        known.add(key);

        if (alarmsSuspended) {
            suspendAlarms();
        }

        closeIdleShards(key);

        return shard;
    };

    const stubFor = (key: string): ShardStub => {
        const remote = options.remote?.(key);

        if (remote !== undefined) {
            return remote;
        }

        return {
            fetch: async (request) => {
                const shard = shardFor(key);

                const { onFetch } = options;

                if (onFetch === undefined) {
                    return new Response(key);
                }

                return track(key, () => onFetch(requestFor(onFetch, request), shard));
            },
            takesShardRequest: true,
        };
    };

    /** Every live shard's recorded failures, cleared as they are reported. */
    const takeAllFailures = (): string[] => [...lateCloseFailures.splice(0), ...[...live.values()].flatMap((entry) => entry.takeFailures())];

    // What is still running, across every shard live now: re-read on each pass, so a shard opened during the last
    // pass, or one that gained background work after its own drain resolved, is seen.
    const pendingWork = (): { labels: string[]; waits: Promise<unknown>[] } => {
        const counts = new Map<string, ShardWorkCounts>();
        const countsFor = (shardKey: string): ShardWorkCounts => {
            let entry = counts.get(shardKey);

            if (entry === undefined) {
                entry = { alarms: 0, background: 0, closing: false, requests: 0 };
                counts.set(shardKey, entry);
            }

            return entry;
        };
        const waits: Promise<unknown>[] = [];

        for (const [shardKey, calls] of inFlight) {
            waits.push(...calls);
            countsFor(shardKey).requests += calls.size;
        }

        for (const [key, entry] of live) {
            const closing = entry.drain();
            const background = entry.pendingBackground();
            const alarmDeliveries = entry.pendingAlarms();

            if (closing !== undefined) {
                countsFor(key).closing = true;
                waits.push(closing);
            }

            if (background > 0) {
                countsFor(key).background = background;
            }

            if (alarmDeliveries > 0) {
                countsFor(key).alarms = alarmDeliveries;
            }

            if (background > 0 || alarmDeliveries > 0) {
                waits.push(entry.drainHost());
            }
        }

        // One line per shard: its key and how much of each kind of work is left, so a cut-off drain is attributable.
        const labels = [...counts].map(([key, pending]) => describeShardWork(key, pending));

        return { labels, waits };
    };

    /**
     * What a shard's dispose must wait for: requests already holding it, an alarm delivery already running (its handler and
     * retry write), and a socket close handler still running.
     */
    const shardWaits = (key: string, entry: LiveShard): Promise<unknown>[] => {
        const closing = entry.drain();
        const alarms = entry.alarmsSettled();

        return [...(inFlight.get(key) ?? []), ...(alarms === undefined ? [] : [alarms]), ...(closing === undefined ? [] : [closing])];
    };

    /** Once nothing holds the registry's shards any more, it has nothing left to close. */
    const settleState = (): void => {
        if (state !== "open" && live.size === 0) {
            state = "closed";
        }
    };

    const disposeWhenIdle = (key: string, entry: LiveShard): void => {
        const waits = shardWaits(key, entry);

        if (waits.length > 0) {
            Promise.allSettled(waits)
                .then(() => {
                    // A forced close() since then already disposed it.
                    if (deferredClose.has(key) && live.get(key) === entry) {
                        disposeWhenIdle(key, entry);
                    }

                    return undefined;
                })
                .catch(() => undefined);

            return;
        }

        deferredClose.delete(key);

        const error = disposeEntry(key, entry);

        if (error !== undefined) {
            // eslint-disable-next-line no-console -- no caller is left to throw to, so the log carries the cause
            console.error("[@lunora/platform-node] shard %s failed to close after the work using it settled", key, error);
            lateCloseFailures.push(`shard ${key} failed to close after the work using it settled`);
        }

        settleState();
    };

    /**
     * Dispose a shard now, returning the error when that fails. It leaves deferredClose only once a dispose succeeds. When work
     * still holds it (an open statement iterator is what makes better-sqlite3 refuse the close), the dispose is tried again
     * once that work settles, as a deferred one is, so the registry can still reach `closed`.
     */
    const disposeNow = (key: string, entry: LiveShard, busy: boolean): unknown => {
        const error = disposeEntry(key, entry);

        if (error === undefined) {
            deferredClose.delete(key);
        } else if (busy && !deferredClose.has(key)) {
            deferredClose.add(key);
            disposeWhenIdle(key, entry);
        }

        return error;
    };

    /** Log what a close() forced and what failed, then throw the failures together so every shard was tried first. */
    const reportClose = (forced: ReadonlyArray<string>, failed: ReadonlyArray<{ error: unknown; key: string }>): void => {
        if (forced.length > 0) {
            // eslint-disable-next-line no-console -- these shards are closed under running work, so the log is the only record of it
            console.error(
                "[@lunora/platform-node] closed %d shard(s) with a request, alarm handler or socket close handler still running: %s",
                forced.length,
                forced.join(", "),
            );
        }

        for (const { error, key } of failed) {
            // eslint-disable-next-line no-console -- the caller gets one aggregate error; each shard's own cause is recorded here
            console.error("[@lunora/platform-node] shard %s failed to close", key, error);
        }

        if (failed.length > 0) {
            throw new AggregateError(
                failed.map(({ error }) => error),
                `@lunora/platform-node: ${String(failed.length)} shard(s) failed to close: ${failed.map(({ key }) => key).join(", ")}`,
            );
        }
    };

    return {
        close: (closeOptions) => {
            if (state === "open") {
                state = "closing";
            }

            stopSweep();

            const forced: string[] = [];
            const failed: { error: unknown; key: string }[] = [];

            // First, before any shard is disposed: no alarm is claimed from here on, so none starts that a dispose would cut
            // short. Its durable row stays, and it fires after a restart.
            suspendAllAlarms();

            for (const [key, entry] of live) {
                const waits = shardWaits(key, entry);

                if (waits.length === 0 || closeOptions?.force === true) {
                    // Forced (after a drain's deadline), a shard is disposed now: work that never settles must not keep its
                    // database open at exit.
                    if (waits.length > 0) {
                        forced.push(key);
                    }

                    const error = disposeNow(key, entry, waits.length > 0);

                    if (error !== undefined) {
                        failed.push({ error, key });
                    }
                } else if (!deferredClose.has(key)) {
                    // A request or close handler still using it: disposed once they settle. Until then it stays live, and a
                    // dispose failing then is logged, reported by the next drain(), and retried by the next close().
                    deferredClose.add(key);
                    disposeWhenIdle(key, entry);
                }
            }

            settleState();

            reportClose(forced, failed);
        },
        drain: async (drainOptions?: DrainOptions): Promise<DrainResult> => {
            const deadline = startDrainDeadline(drainOptions);

            try {
                // Done only when a full pass over every shard finds nothing running, not when the work one pass saw settles.
                for (let work = pendingWork(); work.waits.length > 0; work = pendingWork()) {
                    // Settled, not all-or-nothing: one shard's failure must not stop the drain from waiting for the others.
                    // eslint-disable-next-line no-await-in-loop -- each pass waits for what it found before looking again
                    if (!(await settlesBefore(Promise.allSettled(work.waits), deadline))) {
                        const pending = pendingWork().labels;

                        // eslint-disable-next-line no-console -- the drain gives up on these, so the log is the only record of what was cut off
                        console.error("[@lunora/platform-node] shard drain deadline passed with work still running: %s", pending.join(", "));

                        return { failed: takeAllFailures(), pending, timedOut: true };
                    }
                }

                return { failed: takeAllFailures(), pending: [], timedOut: false };
            } finally {
                deadline.cancel();
            }
        },
        directory: {
            get: (id) => stubFor(String(id)),
            getByName: (name) => stubFor(name),
            // The key itself. There is nothing to hide behind an opaque id — no
            // cross-node routing, no jurisdiction — and the contract types `id`
            // as `unknown`, so this is a legitimate if degenerate choice.
            idForName: (name) => name,
        },
        idle: () => pendingWork().waits.length === 0,
        pending: () => pendingWork().labels,
        rearmPersistedAlarms: () => {
            refuseUnlessOpen();

            const { directory } = options;

            if (directory === undefined) {
                return [];
            }

            const rearmed: string[] = [];

            for (const key of known) {
                // Opening a shard re-arms its stored alarm; one with no alarm stays closed, so a restart opens only these.
                if (
                    !live.has(key) &&
                    options.remote?.(key) === undefined &&
                    hasPersistedAlarm(join(directory, `${encodeShardKey(key)}${SHARD_FILE_SUFFIX}`), key)
                ) {
                    // One unreadable shard fails only itself, as it would on its first request: the others still re-arm and the
                    // process still starts.
                    try {
                        shardFor(key);
                        rearmed.push(key);
                    } catch (error: unknown) {
                        // eslint-disable-next-line no-console -- the shard stays unopened; this records why its alarm was not re-armed
                        console.error("[@lunora/platform-node] could not open shard %s to re-arm its persisted alarm", key, error);
                    }
                }
            }

            return rearmed;
        },
        listShardKeys: () => {
            // Another thread can have created a shard since this one looked.
            if (options.remote !== undefined && options.directory !== undefined) {
                readStoredKeys(options.directory);
            }

            return [...known];
        },
        shardFor,
        suspendAlarms: suspendAllAlarms,
    };
};

export { SHARD_FILE_SUFFIX };
