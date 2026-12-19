/**
 * Continuous change-data export tap (plan 170) — the outbound counterpart to the
 * CDC-in path. Where `./export-stream` is a point-in-time snapshot and
 * `./connector-cdc` powers the STATELESS warehouse pull (the consumer owns the
 * cursor), this module drives a SERVER-owned continuous drain: it reads the
 * ordered per-shard change feed off the op-log (via the coordinator's
 * `orchestrateCdcSync`), delivers each shard's changes to a {@link ExportSink},
 * and persists a durable per-shard cursor so the next pass resumes where this one
 * stopped.
 *
 * Delivery guarantees (plan 170 exit criteria). Ordered, per shard: a shard's
 * changes arrive in op-log `seq` order and are delivered as one ordered batch,
 * with shards independent. At-least-once: a shard's cursor is persisted ONLY
 * after its batch is acknowledged by the sink, so a crash between delivery and
 * cursor-write replays the batch (never at-most-once); the durable cursor mirrors
 * the `__lunora_source_cursor` watermark used by CDC-in. Backpressure without
 * stalling the shard: the tap is a READER of the op-log, so a failing sink never
 * blocks shard writes — on a persistent sink failure the tap retries with
 * exponential backoff and, if still failing, leaves that shard's cursor
 * un-advanced so the next pass re-delivers, while other shards (and the shard's
 * own writes) proceed unaffected.
 */
import { constantTimeEqual } from "../../../shared/constant-time-equal";
import { signSiblingBody } from "../../../shared/relay-signature";
import { shardCdcPageSize } from "./connector-cdc";
import { toPortableDocument } from "./portable-json";
import type { QueryCoordinator } from "./query-coordinator";
import type { ShardNamespaceLike } from "./resolve-shard";

/**
 * One change in the export stream — a clean projection of the raw op-log CDC
 * record that preserves `seq` (for ordering / idempotency downstream) and the
 * post-image `doc`. A delete carries no `doc`; the primary key survives in `id`.
 */
interface ExportChange {
    doc?: Record<string, unknown>;
    id?: string;
    op: "delete" | "insert" | "update" | "upsert";
    seq?: number;
    table: string;
    ts?: number;
}

/** One shard's batch handed to a sink. `cursor` is the new watermark this batch advances the shard to on ack. */
interface ExportBatch {
    changes: ReadonlyArray<ExportChange>;
    cursor: number;
    shardKey: string;
    sink: string;
}

/**
 * An export sink. `deliver` MUST reject (throw) when the batch was not durably
 * accepted downstream — a resolved promise is treated as an acknowledgement and
 * advances the cursor. Build one with {@link defineExportSink}, or use the
 * built-in {@link webhookExportSink} / {@link r2Sink}.
 */
interface ExportSink {
    deliver: (batch: ExportBatch) => Promise<void>;
    name: string;
}

/**
 * Durable per-shard cursor store, keyed by sink name. Mirrors the
 * `__lunora_source_cursor` watermark from CDC-in: the last op-log `seq` each
 * shard was delivered through. Injected so the tap stays testable and workerd-safe
 * — {@link createMemoryCursorStore} for tests, {@link createKvCursorStore} for a
 * deployment.
 */
interface ExportCursorStore {
    read: (sink: string) => Promise<Record<string, number>>;
    write: (sink: string, cursors: Record<string, number>) => Promise<void>;
}

/** A shard the tap could not drain this pass (sink failure or shard error); its cursor was left un-advanced for retry. */
interface ExportTapFailure {
    error: string;
    shardKey: string;
}

/** Outcome of one drain pass. */
interface ExportTapResult {
    /** The persisted per-shard cursor map after this pass. */
    cursors: Record<string, number>;
    /** Total changes handed to a sink and acknowledged this pass. A sink that filters changes out still acknowledges them, so they count here. */
    delivered: number;
    /** Shards left un-advanced (retry pending). Their presence does not stall other shards or the shard's writes. */
    failures: ReadonlyArray<ExportTapFailure>;
    /** `true` when any shard returned a full page (more changes likely remain) or any shard failed — the caller should schedule another pass. */
    hasMore: boolean;
    /** Number of shards inspected this pass. */
    shards: number;
}

/** Options for one {@link runExportTap} drain pass. */
interface RunExportTapOptions {
    /** Cross-shard coordinator providing the op-log change feed. */
    coordinator: QueryCoordinator;
    /** Durable cursor store (per-shard watermark). */
    cursorStore: ExportCursorStore;

    /**
     * Shard to drain when registry discovery finds nothing — normally the
     * worker's `"__root__"` — or `null` to keep an empty discovery as an empty
     * pass. Forwarded verbatim to `orchestrateCdcSync`, and required for the
     * same reason it is required there: a registry only knows the keys an app
     * registers for its `.shardBy(...)` tables, so on a plain root-DO app
     * discovery is `[]` and a caller that omitted this drained no shards while
     * reporting `{ delivered: 0, hasMore: false }` against a full change feed.
     */
    defaultShardKey: string | null;
    /** Headers forwarded to each shard (identity / admin bearer). */
    headers?: Record<string, string>;
    /** Base backoff in ms for the first retry (doubles each attempt, capped at `maxBackoffMs`). Defaults to `100`. */
    initialBackoffMs?: number;
    /** Per-shard page size. */
    limit?: number;
    /** Cap on the exponential backoff delay. Defaults to `5000`. */
    maxBackoffMs?: number;
    /** Retries after the first delivery attempt before a shard is left for the next pass. Defaults to `3`. */
    maxRetries?: number;
    /** The shard DO namespace to fan the feed across. */
    shardDO: ShardNamespaceLike;
    /** The sink to deliver to. */
    sink: ExportSink;
    /** Injected sleep (defaults to a real timer) so tests drive backoff deterministically. */
    sleep?: (ms: number) => Promise<void>;
    /** Tables driving shard discovery (union of their live shard keys). */
    tables: ReadonlyArray<string>;
}

/** Real timer sleep; swapped out in tests via {@link RunExportTapOptions.sleep}. */
const defaultSleep = (ms: number): Promise<void> =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

/**
 * Project a raw op-log CDC record (`{ id, op, seq, table, ts, doc? }`) into a
 * clean {@link ExportChange}. Mirrors `./connector-cdc`'s `flattenCdcChange` but
 * PRESERVES `seq` / `id` / `ts` so a downstream warehouse can order and dedupe.
 *
 * The raw record arrives in wire form (the shard admin RPC encodes its result),
 * so `doc` is mapped through {@link toPortableDocument} — every sink NDJSON-encodes
 * it straight to a third party, where a `["$lunora.wire$","bigint",…]` tag would
 * land as an array instead of a value.
 */
const sanitizeChange = (raw: Record<string, unknown>): ExportChange => {
    const table = typeof raw["table"] === "string" ? raw["table"] : "";
    const rawOp = typeof raw["op"] === "string" ? raw["op"] : "";
    const op: ExportChange["op"] = rawOp === "delete" || rawOp === "insert" || rawOp === "update" ? rawOp : "upsert";
    const id = typeof raw["id"] === "string" ? raw["id"] : undefined;
    const documentRow = raw["doc"] && typeof raw["doc"] === "object" ? toPortableDocument(raw["doc"] as Record<string, unknown>) : undefined;
    const seq = typeof raw["seq"] === "number" && Number.isFinite(raw["seq"]) ? raw["seq"] : undefined;
    const ts = typeof raw["ts"] === "number" && Number.isFinite(raw["ts"]) ? raw["ts"] : undefined;

    return {
        op,
        table,
        ...(documentRow === undefined ? {} : { doc: documentRow }),
        ...(id === undefined ? {} : { id }),
        ...(seq === undefined ? {} : { seq }),
        ...(ts === undefined ? {} : { ts }),
    };
};

/** Deliver a batch, retrying on failure with exponential backoff. Throws the last error once retries are exhausted. */
const deliverWithRetry = async (
    sink: ExportSink,
    batch: ExportBatch,
    maxRetries: number,
    initialBackoffMs: number,
    maxBackoffMs: number,
    sleep: (ms: number) => Promise<void>,
): Promise<void> => {
    let attempt = 0;

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- intentional retry loop; exits via return (ack) or throw (exhausted)
    while (true) {
        try {
            // eslint-disable-next-line no-await-in-loop -- sequential by design: each retry must complete before the next backoff
            await sink.deliver(batch);

            return;
        } catch (error: unknown) {
            if (attempt >= maxRetries) {
                throw error instanceof Error ? error : new Error(String(error));
            }

            const delay = Math.min(initialBackoffMs * 2 ** attempt, maxBackoffMs);

            // eslint-disable-next-line no-await-in-loop -- backoff pause between sequential retries
            await sleep(delay);
            attempt += 1;
        }
    }
};

/**
 * Run one drain pass of the export tap for a single sink. Reads the durable
 * cursor, pulls the op-log change feed, delivers each shard's ordered batch (with
 * retry/backoff), advances only the cursors of shards the sink acknowledged, and
 * persists the merged cursor map. Idempotent to schedule repeatedly (cron / admin
 * poke); `hasMore` signals whether another pass is warranted immediately.
 */
const runExportTap = async (options: RunExportTapOptions): Promise<ExportTapResult> => {
    const {
        coordinator,
        cursorStore,
        defaultShardKey,
        headers,
        initialBackoffMs = 100,
        limit,
        maxBackoffMs = 5000,
        maxRetries = 3,
        shardDO,
        sink,
        sleep = defaultSleep,
        tables,
    } = options;

    const priorCursors = await cursorStore.read(sink.name);
    const feed = await coordinator.orchestrateCdcSync(shardDO, { cursors: priorCursors, defaultShardKey, headers, limit, tables });

    const nextCursors: Record<string, number> = { ...priorCursors };
    const failures: ExportTapFailure[] = [];
    let delivered = 0;
    let hasMore = false;

    for (const shard of feed.shards) {
        // A shard the feed itself could not read (timeout / error): leave its
        // cursor untouched so the next pass retries. Never blocks other shards.
        if (shard.error) {
            failures.push({ error: shard.error.message, shardKey: shard.shardKey });
            hasMore = true;

            continue;
        }

        const rawChanges = shard.changes ?? [];

        // Empty page → nothing to deliver; still advance to the shard's reported
        // cursor (it may have moved past filtered rows), a safe no-op for the sink.
        if (rawChanges.length === 0) {
            nextCursors[shard.shardKey] = shard.cursor;

            continue;
        }

        const changes = rawChanges.map((change) => sanitizeChange(change));
        const batch: ExportBatch = { changes, cursor: shard.cursor, shardKey: shard.shardKey, sink: sink.name };

        try {
            // eslint-disable-next-line no-await-in-loop -- shards drained sequentially; a per-shard failure must not abort the others (handled below)
            await deliverWithRetry(sink, batch, maxRetries, initialBackoffMs, maxBackoffMs, sleep);

            // Ack: advance the cursor. At-least-once — the cursor moves only after
            // the sink confirms receipt.
            nextCursors[shard.shardKey] = shard.cursor;
            delivered += changes.length;

            // Against the page size the SHARD applied, not the caller's `limit`:
            // `limit` is optional on the tap and the shard defaults an absent one
            // to 1000, so this used to report `hasMore: false` while a full page
            // was still pending — a cron drained 1000 rows per tick and called it
            // caught up.
            if (rawChanges.length >= shardCdcPageSize(limit)) {
                hasMore = true;
            }
        } catch (error: unknown) {
            // Persistent sink failure for THIS shard: leave the cursor un-advanced
            // (backpressure) so the next pass re-delivers. Other shards proceed.
            failures.push({ error: error instanceof Error ? error.message : String(error), shardKey: shard.shardKey });
            hasMore = true;
        }
    }

    // Persist whatever progress we made — partial advancement is safe and is the
    // point of at-least-once + a durable cursor.
    await cursorStore.write(sink.name, nextCursors);

    return { cursors: nextCursors, delivered, failures, hasMore, shards: feed.shards.length };
};

/**
 * Define a custom export sink. A thin identity wrapper that validates the shape
 * and gives call sites a named factory symmetric with `defineExportSink` in the
 * plan. The `deliver` contract: resolve on durable acceptance, reject otherwise.
 */
const defineExportSink = (config: ExportSink): ExportSink => {
    if (typeof config.name !== "string" || config.name.length === 0) {
        throw new Error("defineExportSink: `name` must be a non-empty string");
    }

    if (typeof config.deliver !== "function") {
        throw new TypeError("defineExportSink: `deliver` must be a function");
    }

    return { deliver: config.deliver, name: config.name };
};

/** NDJSON encode a batch's changes (one JSON object per line). Shared by the webhook + R2 sinks. */
const encodeNdjson = (changes: ReadonlyArray<ExportChange>): string => `${changes.map((change) => JSON.stringify(change)).join("\n")}\n`;

/** `fetch`-like signature so the webhook sink is testable without a real network. */
type FetchLike = (input: string, init: { body: string; headers: Record<string, string>; method: string }) => Promise<{ ok: boolean; status: number }>;

/** Data-change actions a webhook sink can subscribe to. */
type WebhookExportAction = "delete" | "insert" | "update";

/** Subset of the change feed a webhook sink delivers. A change must satisfy every list that is given. */
interface WebhookExportFilter {
    actions?: ReadonlyArray<WebhookExportAction>;
    tables?: ReadonlyArray<string>;
}

/** Config for {@link webhookExportSink}. */
interface WebhookExportSinkConfig {
    fetchImpl?: FetchLike;
    /** Subscribe to a subset of tables and actions; filtered-out changes still advance the shard cursor. */
    filter?: WebhookExportFilter;
    headers?: Record<string, string>;
    name: string;
    /** Injected clock (ms since epoch) for the signing timestamp; tests only. */
    now?: () => number;
    /** Signs every delivery (HMAC-SHA256) so the receiver can authenticate the sender and reject a replay. */
    secret?: string;
    url: string;
}

/** Lowercase hex HMAC-SHA256 of `${timestamp}.${body}`; the signed payload shared by signing and verification. */
const signPayload = async (secret: string, timestamp: string, body: string): Promise<string> => signSiblingBody(secret, `${timestamp}.${body}`);

const SIGNATURE_VERSION_PREFIX = "v1=";
const DEFAULT_TOLERANCE_SECONDS = 300;
const TIMESTAMP_PATTERN = /^\d{1,15}$/u;

/** Input to {@link verifyWebhookSignature}: the raw request body and the two signing headers, as received. */
interface VerifyWebhookSignatureOptions {
    /** The raw request body, byte for byte as received (not re-serialised). */
    body: string;
    /** Injected clock (ms since epoch); tests only. */
    now?: () => number;
    secret: string;
    /** The `x-lunora-signature` header value. */
    signature: string;
    /** The `x-lunora-timestamp` header value (unix seconds). */
    timestamp: string;
    /** Maximum age (and clock skew into the future) of the timestamp, in seconds. Defaults to `300`. */
    toleranceSeconds?: number;
}

/**
 * Verify a delivery signed by {@link webhookExportSink}. Resolves `true` only when
 * the timestamp is inside the tolerance window (so a captured request cannot be
 * replayed later) and the HMAC over `<timestamp>.<body>` matches, compared in
 * constant time. Malformed input (a bad timestamp or signature) resolves `false`;
 * only a misconfigured call (an empty `secret`, a negative tolerance) throws.
 */
const verifyWebhookSignature = async (options: VerifyWebhookSignatureOptions): Promise<boolean> => {
    const { body, now = Date.now, secret, signature, timestamp, toleranceSeconds = DEFAULT_TOLERANCE_SECONDS } = options;

    if (secret.length === 0 || !Number.isFinite(toleranceSeconds) || toleranceSeconds < 0) {
        throw new TypeError("verifyWebhookSignature: `secret` must be non-empty and `toleranceSeconds` a non-negative number");
    }

    // Digits only: `Number("0x10")`, `"1e3"` and `" 5 "` would otherwise parse into a timestamp the sender never wrote.
    if (!TIMESTAMP_PATTERN.test(timestamp)) {
        return false;
    }

    if (Math.abs(now() / 1000 - Number(timestamp)) > toleranceSeconds) {
        return false;
    }

    if (!signature.startsWith(SIGNATURE_VERSION_PREFIX)) {
        return false;
    }

    return constantTimeEqual(await signPayload(secret, timestamp, body), signature.slice(SIGNATURE_VERSION_PREFIX.length).toLowerCase());
};

/** Header names are case-insensitive: lowercased, so a custom `X-Lunora-Signature` cannot sit next to the signing header and be merged into it by `fetch`. */
const lowercaseKeys = (headers: Record<string, string> | undefined): Record<string, string> =>
    Object.fromEntries(Object.entries(headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]));

const WEBHOOK_ACTIONS: ReadonlySet<string> = new Set<WebhookExportAction>(["delete", "insert", "update"]);

/** Reject filter shapes that would silently subscribe to nothing. */
const assertWebhookFilter = (filter: WebhookExportFilter): void => {
    for (const [key, values] of [
        ["tables", filter.tables],
        ["actions", filter.actions],
    ] as const) {
        if (values?.length === 0) {
            throw new Error(`webhookExportSink: \`filter.${key}\` must not be empty (it would deliver nothing); omit it to receive everything`);
        }
    }

    for (const action of filter.actions ?? []) {
        if (!WEBHOOK_ACTIONS.has(action)) {
            throw new Error(`webhookExportSink: unknown \`filter.actions\` entry "${action}"`);
        }
    }
};

/**
 * Whether a change passes the filter. The tap maps an op it does not recognise to
 * `upsert`, which may be either an insert or an update, so it passes whenever one
 * of those two is subscribed.
 */
const matchesWebhookFilter = (change: ExportChange, filter: WebhookExportFilter): boolean => {
    if (filter.tables && !filter.tables.includes(change.table)) {
        return false;
    }

    if (!filter.actions) {
        return true;
    }

    return change.op === "upsert" ? filter.actions.includes("insert") || filter.actions.includes("update") : filter.actions.includes(change.op);
};

/**
 * Canonical, order-independent text for a filter, so the same subscription always yields the same identity.
 * Entries are percent-encoded (a table name may contain `,` or `;`, which would otherwise make two different
 * subscriptions spell the same text, and a header value must stay ASCII) and sorted by code unit rather than
 * by locale, so every runtime agrees on the order.
 */
const byCodeUnit = (a: string, b: string): number => {
    if (a === b) {
        return 0;
    }

    return a < b ? -1 : 1;
};

const webhookFilterId = (filter: WebhookExportFilter): string => {
    const list = (values: ReadonlyArray<string> | undefined): string =>
        values
            ? values
                  .map((value) => encodeURIComponent(value))
                  .toSorted(byCodeUnit)
                  .join(",")
            : "";

    return `tables=${list(filter.tables)};actions=${list(filter.actions)}`;
};

/**
 * Built-in webhook sink: POST the shard's changes as an NDJSON body to `url`. A
 * non-2xx response rejects, so the tap retries + applies backpressure. Idempotency
 * headers (`x-lunora-sink`, `x-lunora-shard`, `x-lunora-cursor`) let the receiver
 * dedupe an at-least-once replay. With `filter`, `x-lunora-filter` names the
 * subscription and belongs in that dedupe key: the same cursor under a different
 * filter carries different rows.
 *
 * With `secret`, each attempt also carries `x-lunora-timestamp`,
 * `x-lunora-signature` (`v1=<hex HMAC-SHA256 of "<timestamp>.<body>">`) and a
 * `x-lunora-delivery-id` that is stable across retries; verify with
 * {@link verifyWebhookSignature}. The shard, cursor and delivery-id headers sit
 * outside the signed payload, so dedupe on authenticated content. With `filter`, a
 * batch whose changes are all filtered out sends no request and resolves, which
 * advances the cursor past them.
 */
const webhookExportSink = (config: WebhookExportSinkConfig): ExportSink => {
    const fetchImpl: FetchLike = config.fetchImpl ?? ((input, init) => fetch(input, init));
    const { filter, secret } = config;
    const now = config.now ?? Date.now;

    if (secret?.length === 0) {
        throw new Error(`webhookExportSink "${config.name}": \`secret\` must be a non-empty string when provided`);
    }

    if (filter) {
        assertWebhookFilter(filter);
    }

    // A batch's (sink, shard, cursor) names a page of the op-log, not the rows a filtered sink sent from it, so the
    // filter is part of the identity: a receiver that dedupes on the triple alone would acknowledge a retry under a
    // changed filter without importing the rows the earlier send left out.
    const filterId = filter ? webhookFilterId(filter) : undefined;

    return defineExportSink({
        deliver: async (batch) => {
            const changes = filter ? batch.changes.filter((change) => matchesWebhookFilter(change, filter)) : batch.changes;

            if (changes.length === 0) {
                return;
            }

            const body = encodeNdjson(changes);
            const signingHeaders: Record<string, string> = {};

            if (secret !== undefined) {
                const timestamp = String(Math.floor(now() / 1000));

                signingHeaders["x-lunora-delivery-id"] =
                    `${batch.sink}:${batch.shardKey}:${String(batch.cursor)}${filterId === undefined ? "" : `:${filterId}`}`;
                signingHeaders["x-lunora-signature"] = `${SIGNATURE_VERSION_PREFIX}${await signPayload(secret, timestamp, body)}`;
                signingHeaders["x-lunora-timestamp"] = timestamp;
            }

            const response = await fetchImpl(config.url, {
                body,
                headers: {
                    "content-type": "application/x-ndjson",
                    "x-lunora-cursor": String(batch.cursor),
                    "x-lunora-shard": batch.shardKey,
                    "x-lunora-sink": batch.sink,
                    ...lowercaseKeys(config.headers),
                    // After the custom headers: a caller-supplied header must not override the identity of the rows sent.
                    ...(filterId === undefined ? {} : { "x-lunora-filter": filterId }),
                    ...signingHeaders,
                },
                method: "POST",
            });

            if (!response.ok) {
                throw new Error(`webhook export sink "${config.name}" returned ${String(response.status)}`);
            }
        },
        name: config.name,
    });
};

/** Minimal R2 bucket surface the sink needs (structurally compatible with an `R2Bucket` binding). */
interface R2PutLike {
    put: (key: string, value: string, options?: { httpMetadata?: { contentType?: string } }) => Promise<unknown>;
}

/**
 * Built-in R2 sink: write each shard's changes as an NDJSON object under
 * `<prefix>/<shardKey>/<cursor>.ndjson`. The cursor in the key makes each object
 * content-addressed by watermark, so an at-least-once replay overwrites the same
 * key rather than duplicating (idempotent at the object level). A `put` rejection
 * propagates so the tap retries.
 */
const r2Sink = (config: { bucket: R2PutLike; name: string; prefix?: string }): ExportSink => {
    let prefix = config.prefix ?? "cdc";

    // Trim trailing slashes without a (backtracking-prone) regex.
    while (prefix.endsWith("/")) {
        prefix = prefix.slice(0, -1);
    }

    return defineExportSink({
        deliver: async (batch) => {
            const key = `${prefix}/${batch.shardKey}/${String(batch.cursor)}.ndjson`;

            await config.bucket.put(key, encodeNdjson(batch.changes), { httpMetadata: { contentType: "application/x-ndjson" } });
        },
        name: config.name,
    });
};

/** In-memory cursor store for tests. `snapshot` exposes the persisted cursors for assertions. */
const createMemoryCursorStore = (): ExportCursorStore & { snapshot: () => Record<string, Record<string, number>> } => {
    const state: Record<string, Record<string, number>> = {};

    return {
        read: (sink) => Promise.resolve({ ...state[sink] }),
        snapshot: () => structuredClone(state),
        write: (sink, cursors) => {
            state[sink] = { ...cursors };

            return Promise.resolve();
        },
    };
};

/** Minimal KV surface the cursor store needs (structurally compatible with a `KVNamespace` binding). */
interface KvLike {
    get: (key: string, type: "json") => Promise<unknown>;
    put: (key: string, value: string) => Promise<unknown>;
}

/**
 * KV-backed durable cursor store. The watermark key mirrors the CDC-in
 * convention (`__lunora_source_cursor`): `__lunora_source_cursor:export:<sink>`.
 * A missing / malformed value reads as the empty map (drain from the beginning),
 * so a fresh sink or a corrupted key can never crash the pass.
 */
const createKvCursorStore = (kv: KvLike, options?: { keyPrefix?: string }): ExportCursorStore => {
    const keyPrefix = options?.keyPrefix ?? "__lunora_source_cursor:export";
    const keyFor = (sink: string): string => `${keyPrefix}:${sink}`;

    return {
        read: async (sink) => {
            const raw = await kv.get(keyFor(sink), "json");

            if (raw === null || typeof raw !== "object") {
                return {};
            }

            const cursors: Record<string, number> = {};

            for (const [shardKey, value] of Object.entries(raw as Record<string, unknown>)) {
                if (typeof value === "number" && Number.isFinite(value)) {
                    cursors[shardKey] = value;
                }
            }

            return cursors;
        },
        write: async (sink, cursors) => {
            await kv.put(keyFor(sink), JSON.stringify(cursors));
        },
    };
};

export type {
    ExportBatch,
    ExportChange,
    ExportCursorStore,
    ExportSink,
    ExportTapFailure,
    ExportTapResult,
    RunExportTapOptions,
    VerifyWebhookSignatureOptions,
    WebhookExportAction,
    WebhookExportFilter,
    WebhookExportSinkConfig,
};
export { createKvCursorStore, createMemoryCursorStore, defineExportSink, r2Sink, runExportTap, sanitizeChange, verifyWebhookSignature, webhookExportSink };
