/**
 * `createNodeQueueHost` — the Node implementation of the `@lunora/queue`
 * binding surface: a `QueueBindingLike` producer per declared queue, and a
 * batched consumer that hands `MessageBatchLike` to the same
 * `dispatchQueueBatch` the Cloudflare host uses.
 *
 * `_lunora_queue_messages` lives on the same `better-sqlite3` connection as the
 * shard, KV, socket, scheduler and workflow tables, so a queue survives a
 * restart for the same reason those do, and `poll()` picks up messages whose
 * visibility elapsed while nothing was running. (Why a table rather than an
 * existing queue library: `plans/306-pluggable-queue-drivers.md` §0 and §1.3.)
 *
 * # Delivery semantics
 *
 * - `visible_at` carries `delaySeconds` on send, and the retry backoff after a
 * failed attempt. A message is invisible until then, which is also how the
 * in-flight window works: claiming a batch pushes `visible_at` out by
 * `visibilityTimeoutMs`, so a crash mid-handler redelivers rather than loses.
 * - `attempts` increments per delivery. On exceeding `maxRetries` the message
 * moves to `deadLetterQueue` if one is declared — as a real message on that
 * queue, so its consumer sees it — and is otherwise parked `state = 'dead'`
 * rather than deleted, because a dropped message with no trace is the thing
 * that makes a queue impossible to debug.
 * - `mode: "pull"` queues are still written to; nothing here consumes them, and
 * `poll()` skips them.
 * - Cloudflare's byte ceilings are enforced on send: 128 KiB per message and
 * 256 KiB per `sendBatch`, measured over the encoded body. `@lunora/queue`
 * leaves both to the platform rather than serializing every body twice on its
 * own send path, and this is the point where those bytes already exist — so a
 * producer that works here is one that survives its first deploy.
 */

import { randomUUID } from "node:crypto";
import { deserialize, serialize } from "node:v8";

import { LunoraError } from "@lunora/errors";
import type { MessageBatchLike, MessageLike, MessageSendRequestLike, QueueBindingLike, QueueContentType, QueueSendOptions } from "@lunora/platform";
import type { QueueDefinition } from "@lunora/queue";
import { isQueueDefinition, queueBindingName, queueDefaultName } from "@lunora/queue";
import type Database from "better-sqlite3";

/** Cloudflare's defaults for the tuning a queue does not set. */
const DEFAULTS = {
    maxBatchSize: 10,
    maxBatchTimeoutSeconds: 5,
    maxRetries: 3,
    retryDelaySeconds: 0,
    visibilityTimeoutMs: 30_000,
};

/**
 * How long one `poll()` keeps delivering further batches of a queue that still has full ones due. The
 * Node container polls the mail queue every 1,000 ms (`MAIL_POLL_INTERVAL_MS` in the CLI's
 * `node-container.ts`) and skips a tick while a poll is in flight, so a poll bounded at one interval
 * keeps that cadence and the next tick carries on. Each queue still gets its first batch past the budget.
 */
const POLL_DRAIN_BUDGET_MS = 1000;

/**
 * The most batches one queue delivers in one `poll()`, whatever the clock says. The time budget alone
 * trusts an injectable clock, and a frozen one with a handler that refills its own queue never ends
 * the poll. At most 100 messages a batch, 100 batches is already more than a one-second budget moves.
 */
const MAX_BATCHES_PER_QUEUE_POLL = 100;

/** Cloudflare caps a per-message delay at 24 hours. */
const MAX_DELAY_SECONDS = 86_400;

/**
 * Cloudflare Queues caps one message at 128 KiB and one `sendBatch` at 256 KiB.
 *
 * `@lunora/queue`'s producer deliberately leaves both to the platform —
 * measuring them there means serializing every body a second time on the send
 * path — "which rejects them clearly". This host is the platform for this
 * target, and it is the only point where the encoded bytes already exist, so
 * the measurement is free here and nowhere else. Without it a producer works
 * all the way through development and fails on its first deploy.
 */
const MAX_MESSAGE_BYTES = 131_072;
const MAX_BATCH_BYTES = 262_144;

/** Row shape of `_lunora_queue_messages`. */
interface MessageRow {
    attempts: number;
    body: Buffer;
    content_type: string;
    enqueued_at: number;
    id: string;
    queue: string;
    visible_at: number;
}

/** Serialize a body for storage under the queue's wire content type. */
const encodeBody = (body: unknown, contentType: QueueContentType): Buffer => {
    switch (contentType) {
        case "bytes": {
            if (body instanceof ArrayBuffer) {
                return Buffer.from(body);
            }

            if (ArrayBuffer.isView(body)) {
                return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
            }

            throw new LunoraError("VALIDATION_ERROR", '@lunora/platform-node: queue contentType "bytes" needs an ArrayBuffer or a typed array');
        }
        case "text": {
            if (typeof body !== "string") {
                throw new LunoraError("VALIDATION_ERROR", '@lunora/platform-node: queue contentType "text" needs a string');
            }

            return Buffer.from(body, "utf8");
        }
        case "v8": {
            return serialize(body);
        }
        default: {
            // `null`, not `undefined`: `JSON.stringify(undefined)` returns
            // `undefined`, which is not a string and cannot be stored.
            // eslint-disable-next-line unicorn/no-null -- see above
            return Buffer.from(JSON.stringify(body ?? null), "utf8");
        }
    }
};

/** Encode a body for the wire and refuse one past Cloudflare's per-message ceiling. */
const encodeMessage = (body: unknown, contentType: QueueContentType, queueName: string): Buffer => {
    const encoded = encodeBody(body, contentType);

    if (encoded.byteLength > MAX_MESSAGE_BYTES) {
        throw new LunoraError(
            "VALIDATION_ERROR",
            `@lunora/platform-node: a message for queue "${queueName}" encodes to ${String(encoded.byteLength)} bytes, over the Cloudflare Queues ceiling of ${String(MAX_MESSAGE_BYTES)} (128 KiB) per message — store the payload and enqueue a reference to it`,
        );
    }

    return encoded;
};

/** Inverse of {@link encodeBody}. */
const decodeBody = (stored: Buffer, contentType: string): unknown => {
    switch (contentType) {
        case "bytes": {
            return stored.buffer.slice(stored.byteOffset, stored.byteOffset + stored.byteLength);
        }
        case "text": {
            return stored.toString("utf8");
        }
        case "v8": {
            return deserialize(stored);
        }
        default: {
            return JSON.parse(stored.toString("utf8")) as unknown;
        }
    }
};

/**
 * Decode a stored body, or surface the failure as a value rather than throwing.
 *
 * Used by the dead-letter listing, where one unreadable row must not take down
 * the whole list — the parked rows are precisely the ones most likely to hold
 * something malformed, and they are the ones an operator is trying to look at.
 */
const safeDecode = (row: { body: Buffer; content_type: string }): unknown => {
    try {
        return decodeBody(row.body, row.content_type);
    } catch {
        return undefined;
    }
};

/** Clamp a caller-supplied delay to the range the contract documents. */
const delayMs = (delaySeconds: number | undefined): number => {
    if (delaySeconds === undefined || !Number.isFinite(delaySeconds)) {
        return 0;
    }

    return Math.min(Math.max(0, Math.ceil(delaySeconds)), MAX_DELAY_SECONDS) * 1000;
};

/**
 * Validate and encode a message now, and return the insert that queues it with
 * the value it will store. Everything that can refuse the message (content type,
 * the 128 KiB ceiling) runs before the insert exists, so a caller can run it
 * inside its own transaction knowing it can only fail on the database itself.
 *
 * `stored` is the encoded bytes decoded back: exactly what a consumer will read,
 * which for a JSON body with a `toJSON()` differs from the object passed in.
 */
type PreparedSend = (message: unknown, sendOptions?: QueueSendOptions) => { insert: () => void; stored: unknown };

/**
 * The synchronous producers behind each host's async `QueueBindingLike`, keyed
 * by host. Package-internal: `createNodeMailHost` needs to put its content
 * reservation and the row insert in one transaction, which the async binding
 * cannot join. Not exported from the package root, so not public API.
 */
const preparedSends = new WeakMap<object, ReadonlyMap<string, PreparedSend>>();

/**
 * The synchronous producer for one declared queue of `host`, by its
 * `lunora/queues.ts` export name. Package-internal: exported from this module
 * for `createNodeMailHost`, never from the package root. Deliberately carries no
 * internal JSDoc tag: `stripInternal` would drop the declaration from the build
 * and leave this module's export statement dangling.
 */
const preparedSendOf = (host: object, exportName: string): PreparedSend => {
    const prepared = preparedSends.get(host)?.get(exportName);

    if (prepared === undefined) {
        throw new LunoraError("INTERNAL", `@lunora/platform-node: no queue "${exportName}" on this host`);
    }

    return prepared;
};

/**
 * The queue name the mail host declares. Reserved: an app queue of this name, on any
 * connection to the same file or in another process, would claim and settle mail
 * rows as its own and drop them. A per-connection registry cannot see a second
 * connection, so the name is refused outright and only the mail host may declare it.
 */
const RESERVED_MAIL_QUEUE_NAME = "lunora-mail";

/** The options objects allowed to declare {@link RESERVED_MAIL_QUEUE_NAME}: only the mail host's. */
const reservedNameHolders = new WeakSet<object>();

/**
 * Mark the options of the one host allowed to declare the reserved mail queue
 * name. Package-internal: exported from this module for `createNodeMailHost`,
 * never from the package root, and not a field of the public options type.
 */
const allowReservedQueueName = <Options extends object>(options: Options): Options => {
    reservedNameHolders.add(options);

    return options;
};

/** The queue names each database connection's hosts declared, so a second host cannot take one. */
const declaredOnConnection = new WeakMap<Database.Database, Set<string>>();

/** One declared queue, resolved from its `defineQueue` result. */
interface CompiledQueue {
    definition: QueueDefinition;
    exportName: string;
    name: string;
}

/** Options for {@link createNodeQueueHost}. */
interface NodeQueueHostOptions<Queues extends Record<string, { isLunoraQueue: true }>> {
    /** Base env merged under the derived `QUEUE_*` bindings. */
    env?: Record<string, unknown>;

    /**
     * The host's clock, in epoch ms. Producers and `poll()` share it, so a
     * `delaySeconds` written by `send` is measured against the same reading
     * `poll` compares it to. Defaults to `Date.now`.
     *
     * Injectable because otherwise the two diverge: a test that captures
     * `Date.now()`, sends, and then polls at `captured + delay` misses by however
     * many milliseconds elapsed in between — and the dead-letter re-enqueue,
     * which stamps `enqueued_at` from the poll clock, mixes two clocks in one
     * column.
     */
    now?: () => number;

    /**
     * Deliver one assembled batch. Wire this to `dispatchQueueBatch` from
     * `@lunora/queue` — the host owns storage and batching, not routing, which is
     * the same split the Cloudflare host has.
     *
     * A rejection retries every message the handler left undecided, matching
     * workerd; a normal return acks them.
     */
    onBatch: (batch: MessageBatchLike) => Promise<void> | void;
    /** The declared queues keyed by their `lunora/queues.ts` export name. */
    queues: Queues;

    /** How long a claimed batch stays invisible before redelivery. Defaults to 30s. */
    visibilityTimeoutMs?: number;
}

/** A fully-wired Node queue host. */
interface NodeQueueHost<Queues extends Record<string, { isLunoraQueue: true }>> {
    /** Per-export-name `QueueBindingLike` — the map `ctx.queues` consumes. */
    readonly bindings: { [K in keyof Queues]: QueueBindingLike };

    /**
     * The parked messages — those that exhausted `maxRetries` with no
     * `deadLetterQueue` declared.
     *
     * `list` + `requeue`, mirroring `SchedulerHost.deadLetter` rather than
     * inspection alone: this host justifies parking with "a dropped message with
     * no trace is the thing that makes a queue impossible to debug", and a trace
     * you can read but not act on is only half of that.
     */
    deadLetters: {
        list: (queue: string) => { attempts: number; body: unknown; id: string }[];
        /** Return a parked message to its queue with `attempts` reset. `false` when no message of a queue this host declared is parked under that id. */
        requeue: (id: string) => boolean;
    };
    /** The caller's `env` plus one `QUEUE_<EXPORT>` binding per queue. */
    readonly env: Record<string, unknown>;

    /**
     * Deliver the batches currently due, queue by queue, and return how many
     * batches were delivered. Each queue gets at least one batch, then further
     * ones while the poll is inside its time budget. Drives the consumer —
     * nothing here runs on a timer, because this host has no dev server to own
     * one yet.
     */
    poll: (now?: number) => Promise<number>;
}

/**
 * Create a Node queue host: one durable table behind every declared queue, a
 * producer binding per queue, and `poll()` to drive the consumer.
 */
export const createNodeQueueHost = <Queues extends Record<string, { isLunoraQueue: true }>>(
    database: Database.Database,
    options: NodeQueueHostOptions<Queues>,
): NodeQueueHost<Queues> => {
    database.pragma("journal_mode = WAL");
    database.exec(`CREATE TABLE IF NOT EXISTS _lunora_queue_messages (
        id TEXT PRIMARY KEY,
        queue TEXT NOT NULL,
        body BLOB NOT NULL,
        content_type TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        visible_at INTEGER NOT NULL,
        enqueued_at INTEGER NOT NULL,
        state TEXT NOT NULL DEFAULT 'pending'
    )`);
    database.exec("CREATE INDEX IF NOT EXISTS _lunora_queue_messages_due ON _lunora_queue_messages (queue, state, visible_at)");

    const insert = database.prepare<[string, string, Buffer, string, number, number]>(
        "INSERT INTO _lunora_queue_messages (id, queue, body, content_type, visible_at, enqueued_at) VALUES (?, ?, ?, ?, ?, ?)",
    );

    /**
     * Claim a batch in ONE statement: select, hide and count the delivery
     * together, returning what was taken.
     *
     * A `SELECT` followed by a separate `UPDATE` is not enough. Within one
     * process the two are safe — `better-sqlite3` is synchronous, so nothing
     * interleaves between them — but two processes on one file both read the
     * same pending rows before either hides them, and both deliver, each telling
     * its handler `attempts: 1`. The consumer cannot even see that it happened.
     * That is not hypothetical here: this table runs in WAL mode and the
     * workflow store beside it exists for "two processes sharing one file".
     */
    const claimBatch = database.prepare<[number, string, number, number], MessageRow>(
        `UPDATE _lunora_queue_messages
         SET attempts = attempts + 1, visible_at = ?
         WHERE id IN (
             SELECT id FROM _lunora_queue_messages
             WHERE queue = ? AND state = 'pending' AND visible_at <= ?
             ORDER BY visible_at, enqueued_at LIMIT ?
         )
         RETURNING *`,
    );
    // Rescheduling only moves the message; the claim is what counts a delivery.
    // Every settlement is fenced on the claimed attempt so a handler that outlived
    // its visibility timeout cannot delete or rewrite the row another process claimed.
    const reschedule = database.prepare<[number, string, number]>(
        "UPDATE _lunora_queue_messages SET visible_at = ? WHERE id = ? AND attempts = ? AND state = 'pending'",
    );
    const remove = database.prepare<[string, number]>("DELETE FROM _lunora_queue_messages WHERE id = ? AND attempts = ?");
    const park = database.prepare<[string, number]>("UPDATE _lunora_queue_messages SET state = 'dead' WHERE id = ? AND attempts = ? AND state = 'pending'");
    const oldestPending = database.prepare<[string, number], { enqueued_at: number }>(
        "SELECT enqueued_at FROM _lunora_queue_messages WHERE queue = ? AND state = 'pending' AND visible_at <= ? ORDER BY enqueued_at LIMIT 1",
    );
    // Capped at the batch size: the count only decides between "none", "a partial batch" and "a full one",
    // and an uncapped COUNT walks every due row on each poll.
    const countPending = database.prepare<[string, number, number], { n: number }>(
        "SELECT COUNT(*) AS n FROM (SELECT 1 FROM _lunora_queue_messages WHERE queue = ? AND state = 'pending' AND visible_at <= ? LIMIT ?)",
    );
    const listDead = database.prepare<[string], MessageRow>("SELECT * FROM _lunora_queue_messages WHERE queue = ? AND state = 'dead' ORDER BY enqueued_at");
    // Scoped to the queues this host declared: the table is shared, and a row of another host's
    // queue (the mail host's, which keeps attempts on requeue for its dedupe check) is not ours to reset.
    const revive = database.prepare<[number, string, string]>(
        "UPDATE _lunora_queue_messages SET state = 'pending', attempts = 0, visible_at = ? WHERE id = ? AND state = 'dead' AND queue IN (SELECT value FROM json_each(?))",
    );

    const compiled: CompiledQueue[] = Object.entries(options.queues).map(([exportName, value]) => {
        if (!isQueueDefinition(value)) {
            throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: "${exportName}" is not a defineQueue result`);
        }

        return { definition: value, exportName, name: value.name ?? queueDefaultName(exportName) };
    });

    const declared = new Set(compiled.map((queue) => queue.name));

    if (declared.has(RESERVED_MAIL_QUEUE_NAME) && !reservedNameHolders.has(options)) {
        throw new LunoraError(
            "VALIDATION_ERROR",
            `@lunora/platform-node: queue name "${RESERVED_MAIL_QUEUE_NAME}" is reserved for the mail host, which would otherwise share its rows with this queue — give the queue another name`,
        );
    }

    // Two app hosts on one connection would both claim a name's rows, each settling the other's.
    const taken = declaredOnConnection.get(database) ?? new Set<string>();
    const clash = [...declared].find((name) => taken.has(name));

    if (clash !== undefined) {
        throw new LunoraError(
            "VALIDATION_ERROR",
            `@lunora/platform-node: queue "${clash}" is already declared by another host on this database connection, and both would claim its rows — give it another name, or a connection of its own`,
        );
    }

    const declaredJson = JSON.stringify([...declared]);

    // Checked once, at construction, because both failures are silent at runtime:
    // a queue that dead-letters to itself re-enqueues with `attempts` reset and
    // redelivers forever, and one that dead-letters to a name nothing declares
    // writes a row on a queue no consumer polls — invisible to `poll()`, invisible
    // to `deadLetters()`, and never reaped. Cloudflare rejects the self-reference
    // at config time; this is the same check, at the only point this host has.
    for (const queue of compiled) {
        const target = queue.definition.deadLetterQueue;

        if (target === undefined) {
            continue;
        }

        if (target === queue.name) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `@lunora/platform-node: queue "${queue.name}" names itself as its own deadLetterQueue, which would redeliver forever`,
            );
        }

        if (!declared.has(target)) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `@lunora/platform-node: queue "${queue.name}" names deadLetterQueue "${target}", which no declared queue provides — its dead letters would be unreachable`,
            );
        }
    }

    const visibilityTimeoutMs = options.visibilityTimeoutMs ?? DEFAULTS.visibilityTimeoutMs;
    const clock = options.now ?? Date.now;

    // Takes the ENCODED body, not the value: every producer path has to measure
    // the bytes against the per-message ceiling before this point anyway, and
    // the dead-letter re-enqueue below already holds the stored buffer — round
    // -tripping that one back through `decodeBody`/`encodeBody` was work whose
    // only possible effect was to re-serialize a payload differently.
    const enqueue = (queueName: string, encoded: Buffer, contentType: QueueContentType, delay: number, now: number): void => {
        insert.run(randomUUID(), queueName, encoded, contentType, now + delay, now);
    };

    /**
     * Settle one message: ack deletes it, retry re-arms it, an exhausted retry dead-letters or parks it.
     * Returns whether the message is due again at `now`, a retry with no delay.
     */
    const settle = (row: MessageRow, queue: CompiledQueue, outcome: "ack" | "retry", retryDelaySeconds: number | undefined, now: number): boolean => {
        if (outcome === "ack") {
            remove.run(row.id, row.attempts);

            return false;
        }

        const maxRetries = queue.definition.maxRetries ?? DEFAULTS.maxRetries;

        // `row.attempts` comes back from `claimBatch`'s `RETURNING`, so it is
        // already the number of the delivery that just failed.
        //
        // Dead-letter once deliveries EXCEED `maxRetries`, because `maxRetries`
        // counts retries *after* the initial delivery — the same
        // `attempts > maxRetries` boundary `@lunora/queue`'s `dispatchQueueBatch`
        // uses to set `deadLettered`. At `>=` the two disagreed: this host buried
        // the message one delivery early, and every message it buried was
        // captured `deadLettered: false`, so the Studio Queues panel could never
        // show one.
        if (row.attempts > maxRetries) {
            const deadLetter = queue.definition.deadLetterQueue;

            if (deadLetter === undefined) {
                park.run(row.id, row.attempts);
            } else {
                // Re-enqueued as a real message on the dead-letter queue rather
                // than flagged in place, so that queue's consumer receives it the
                // way it receives anything else. Only the claim holder may move it,
                // and both writes commit together so a crash cannot lose the message.
                database.transaction(() => {
                    const moved = remove.run(row.id, row.attempts);

                    if (moved.changes > 0) {
                        enqueue(deadLetter, row.body, row.content_type as QueueContentType, 0, now);
                    }
                })();
            }

            return false;
        }

        const delay = delayMs(retryDelaySeconds ?? queue.definition.retryDelay ?? DEFAULTS.retryDelaySeconds);

        reschedule.run(now + delay, row.id, row.attempts);

        return delay === 0;
    };

    const bindings: Record<string, QueueBindingLike> = {};
    const env: Record<string, unknown> = { ...options.env };
    const preparedByQueue = new Map<string, PreparedSend>();

    for (const queue of compiled) {
        const prepareSend: PreparedSend = (message, sendOptions) => {
            const contentType = sendOptions?.contentType ?? "json";
            const encoded = encodeMessage(message, contentType, queue.name);
            const delay = delayMs(sendOptions?.delaySeconds);

            // Decoded only when read, and once: the mail host asks for it, but the app queues'
            // own sends (through the binding below) never do, and must not pay a decode per send.
            let decoded: { value: unknown } | undefined;

            return {
                insert: () => {
                    enqueue(queue.name, encoded, contentType, delay, clock());
                },
                get stored(): unknown {
                    decoded ??= { value: decodeBody(encoded, contentType) };

                    return decoded.value;
                },
            };
        };

        preparedByQueue.set(queue.exportName, prepareSend);

        const binding: QueueBindingLike = {
            // eslint-disable-next-line @typescript-eslint/require-await -- the contract is async so a real binding can await the network; SQLite is synchronous
            send: async (message: unknown, sendOptions?: QueueSendOptions): Promise<unknown> => {
                prepareSend(message, sendOptions).insert();

                return undefined;
            },
            // eslint-disable-next-line @typescript-eslint/require-await -- see `send`
            sendBatch: async (messages: Iterable<MessageSendRequestLike>, batchOptions?: { delaySeconds?: number }): Promise<unknown> => {
                const now = clock();
                const batchDelay = delayMs(batchOptions?.delaySeconds);
                // Encoded up front, so both ceilings are checked before a single
                // row is written — and so the batch total is the sum of the same
                // bytes that go on the wire rather than a second estimate.
                const prepared = [...messages].map((message) => {
                    const contentType = message.contentType ?? "json";

                    return {
                        contentType,
                        delay: message.delaySeconds === undefined ? batchDelay : delayMs(message.delaySeconds),
                        encoded: encodeMessage(message.body, contentType, queue.name),
                    };
                });
                const total = prepared.reduce((sum, message) => sum + message.encoded.byteLength, 0);

                if (total > MAX_BATCH_BYTES) {
                    throw new LunoraError(
                        "VALIDATION_ERROR",
                        `@lunora/platform-node: a sendBatch for queue "${queue.name}" encodes to ${String(total)} bytes, over the Cloudflare Queues ceiling of ${String(MAX_BATCH_BYTES)} (256 KiB) per batch — split it across more calls`,
                    );
                }

                // One transaction: a half-written batch is the failure mode a
                // caller cannot see and cannot undo.
                database.transaction(() => {
                    for (const message of prepared) {
                        enqueue(queue.name, message.encoded, message.contentType, message.delay, now);
                    }
                })();

                return undefined;
            },
        };

        bindings[queue.exportName] = binding;
        env[queueBindingName(queue.exportName)] = binding;
    }

    /**
     * Assemble and deliver one batch for `queue`: `"none"` when nothing is due, `"more"` when the batch was
     * full and none of its messages is due again at `now` (so the queue may hold a further batch), and
     * `"last"` otherwise. A partial batch emptied the queue when it was claimed, so whatever is due after
     * it (a requeue, a retry with no delay, a send from the handler) was made due by this poll and waits
     * for the next one, as it did when a poll delivered a single batch.
     */
    const deliverOne = async (queue: CompiledQueue, now: number): Promise<"last" | "more" | "none"> => {
        const maxBatchSize = Math.min(Math.max(1, queue.definition.maxBatchSize ?? DEFAULTS.maxBatchSize), 100);
        const pending = countPending.get(queue.name, now, maxBatchSize)?.n ?? 0;

        if (pending === 0) {
            return "none";
        }

        // A partial batch waits for `maxBatchTimeout` so a trickle of messages
        // is not delivered one at a time; a full batch goes immediately.
        if (pending < maxBatchSize) {
            const oldest = oldestPending.get(queue.name, now)?.enqueued_at;
            // Clamped to the 0-60 the contract documents; `maxBatchSize` was
            // already clamped and this was not, so a negative value silently
            // turned every batch into a single-message delivery.
            const timeoutMs = Math.min(Math.max(0, queue.definition.maxBatchTimeout ?? DEFAULTS.maxBatchTimeoutSeconds), 60) * 1000;

            if (oldest !== undefined && now - oldest < timeoutMs) {
                return "none";
            }
        }

        // One statement, so the rows are hidden and counted in the same write
        // that selects them — see `claimBatch`. `.immediate()` takes the write
        // lock up front rather than upgrading mid-transaction, which is what
        // makes the claim safe against a second process rather than merely
        // against a second call in this one.
        const rows = database.transaction(() => claimBatch.all(now + visibilityTimeoutMs, queue.name, now, maxBatchSize)).immediate();

        if (rows.length === 0) {
            return "none";
        }

        const decided = new Map<string, { delaySeconds?: number; outcome: "ack" | "retry" }>();

        const messages: MessageLike[] = rows.map((row) => {
            return {
                ack: () => {
                    decided.set(row.id, { outcome: "ack" });
                },
                attempts: row.attempts,
                body: decodeBody(row.body, row.content_type),
                id: row.id,
                retry: (retryOptions?: { delaySeconds?: number }) => {
                    decided.set(row.id, { delaySeconds: retryOptions?.delaySeconds, outcome: "retry" });
                },
                timestamp: new Date(row.enqueued_at),
            };
        });

        const batch: MessageBatchLike = {
            ackAll: () => {
                for (const row of rows) {
                    decided.set(row.id, { outcome: "ack" });
                }
            },
            messages,
            queue: queue.name,
            retryAll: (retryOptions?: { delaySeconds?: number }) => {
                for (const row of rows) {
                    decided.set(row.id, { delaySeconds: retryOptions?.delaySeconds, outcome: "retry" });
                }
            },
        };

        // workerd's rule: a handler that returns acks whatever it left undecided,
        // and a handler that throws retries it.
        let undecided: "ack" | "retry" = "ack";

        try {
            await options.onBatch(batch);
        } catch {
            undecided = "retry";
        }

        // Settled on the batch's own clock. `poll(now)` is the caller's notion of
        // time and a retry delay measured against `Date.now()` instead would drift
        // from it by however long the handler ran.
        const redue = database.transaction(() => {
            let anyDue = false;

            for (const row of rows) {
                const decision = decided.get(row.id);

                anyDue = settle(row, queue, decision?.outcome ?? undecided, decision?.delaySeconds, now) || anyDue;
            }

            return anyDue;
        })();

        return redue || rows.length < maxBatchSize ? "last" : "more";
    };

    const host: NodeQueueHost<Queues> = {
        bindings: bindings as NodeQueueHost<Queues>["bindings"],
        deadLetters: {
            list: (queueName: string) =>
                listDead.all(queueName).map((row) => {
                    return { attempts: row.attempts, body: safeDecode(row), id: row.id };
                }),
            requeue: (id: string) => revive.run(clock(), id, declaredJson).changes > 0,
        },
        env,
        poll: async (now = clock()): Promise<number> => {
            const started = clock();
            let delivered = 0;

            for (const queue of compiled) {
                // Pull queues are written to but never consumed here — an external
                // worker polls them over HTTP, which this host does not serve.
                if (queue.definition.mode === "pull") {
                    continue;
                }

                // Drained batch after batch, so a backlog is not held to one batch per poll. Only a full
                // batch with nothing re-armed for `now` continues: a message retried with no delay would
                // otherwise be redelivered at once and spend its retries in one poll.
                let batches = 0;

                // eslint-disable-next-line no-await-in-loop -- queues are settled one at a time so a batch's writes land before the next queue is claimed
                for (let outcome = await deliverOne(queue, now); outcome !== "none"; outcome = await deliverOne(queue, now)) {
                    delivered += 1;
                    batches += 1;

                    if (outcome === "last" || batches >= MAX_BATCHES_PER_QUEUE_POLL || clock() - started >= POLL_DRAIN_BUDGET_MS) {
                        break;
                    }
                }
            }

            return delivered;
        },
    };

    preparedSends.set(host, preparedByQueue);

    // Reserved last, after every construction check above has passed and with nothing left that
    // can throw: a rejected construction (a dead-letter queue that names itself or nothing) must
    // not leave its names taken, or a corrected retry on the same connection would be refused.
    for (const name of declared) {
        taken.add(name);
    }

    declaredOnConnection.set(database, taken);

    return host;
};

export { allowReservedQueueName, preparedSendOf, RESERVED_MAIL_QUEUE_NAME };
export type { NodeQueueHost, NodeQueueHostOptions, PreparedSend };
