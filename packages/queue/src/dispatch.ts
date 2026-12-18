/**
 * `dispatchQueueBatch` — routes a delivered `MessageBatch` to the matching
 * `defineQueue` push handler and runs it inside a Lunora queue context. The
 * generated worker `queue()` entry (wired by codegen into `createWorker`) calls
 * this with the project's queue registry. Node-safe so it's unit-testable with
 * plain-object batches.
 *
 * The batch is always instrumented: each message is wrapped so it carries a
 * `run` pinned to its own id (that pin is what makes poison-message isolation
 * work — see {@link resolveAttributedFailure}) and so its final disposition —
 * ack / retry / error — is observed. Delivery semantics are unchanged by the
 * instrumentation: the wrappers call the real `ack`/`retry`/`ackAll`/`retryAll`,
 * and an unattributed handler error is re-thrown so workerd still retries the
 * batch. When an `options.capture` sink is supplied (the codegen worker wires
 * the dev queue catcher's sink), the observed dispositions are turned into
 * records and handed to the sink after the handler runs.
 */
import type { ArgsOf, DispatchRunFunction, FunctionReference, RunFunctionOptions } from "@lunora/dispatch";
// eslint-disable-next-line import/no-extraneous-dependencies -- @lunora/dispatch is a devDependency on purpose: packem inlines it into this bundle, so it is not a published runtime dep
import { DEFAULT_QUEUE_MAX_RETRIES, getDispatchMessageId, isDeterministicDispatchFailure, isDispatchDecline, retryDeclinedMessage } from "@lunora/dispatch";
import { LunoraError, toErrorBody } from "@lunora/errors";

import { openRequeue, sealRequeue } from "./requeue-envelope";
import { createQueueRunContext } from "./run-context";
import type {
    MessageBatchLike,
    MessageLike,
    QueueBindingLike,
    QueueDefinition,
    QueueLivePublisher,
    QueueMessage,
    QueueMessageBatch,
    QueueRetryOptions,
    SubscriptionDefinition,
} from "./types";
import type { BodyVerdict } from "./validate-body";
import { checkBody } from "./validate-body";

/** One declared queue, keyed for batch routing by its stable wrangler name. */
interface QueueRegistryEntry {
    /**
     * The queue's own producer binding on `env` (`QUEUE_*`). A message whose
     * dispatch is declined on its last delivery is re-enqueued through it (see
     * {@link resolveDeclinedBatch}); without it that message is dead-lettered or
     * dropped, and logged. Codegen always emits it.
     */
    binding?: string;

    /**
     * The `defineQueue` result (carries the push handler). The body type is
     * erased to `any` here because the registry is heterogeneous — different
     * queues carry different message bodies, and the handler param is
     * contravariant, so a precise `QueueDefinition<Body>` would not be assignable
     * to a shared `unknown`-bodied slot. Runtime dispatch passes the delivered
     * batch straight through, so the erasure is type-only.
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous registry; see doc above
    definition: QueueDefinition<any>;
    /** The `lunora/queues.ts` export name, for log correlation. */
    exportName: string;
}

/** Map of stable wrangler queue name → registry entry, built by codegen. */
type QueueRegistry = Record<string, QueueRegistryEntry>;

/** The disposition a consumer left one message in for a single delivery attempt. */
type QueueMessageOutcome = "ack" | "error" | "retry";

/**
 * One consumed message as captured by {@link dispatchQueueBatch} and handed to an
 * {@link QueueCaptureSink}. Structurally matches `@lunora/do`'s
 * `RecordQueueMessageInput` (the reserved `recordQueueMessage` admin RPC payload);
 * the two packages share only this contract, so keep them in sync by hand.
 */
interface CapturedQueueMessage {
    /** Delivery attempt number for this message (`message.attempts`). */
    attempts: number;
    /** The message body (JSON-encoded + capped by the catcher). */
    body: unknown;

    /**
     * `true` when this failed delivery was the message's last (its retries are
     * exhausted) AND the queue declares a `deadLetterQueue` for it to land in.
     * Stays `false` for a queue with no DLQ, where the broker drops the
     * exhausted message instead — `attempts > maxRetries` with
     * `outcome !== "ack"` is what identifies that case.
     *
     * Read from the `defineQueue` DECLARATION, because a consumer has no
     * runtime API that exposes its deployed `queues.consumers[]` settings. It is
     * true of the deployed broker only as far as Lunora's binding reconcile (run
     * by `lunora dev`, `deploy` and `prepare`) keeps the two in step: it writes
     * every declared tuning field onto the consumer, including onto one that
     * already exists, and takes a field back out once `defineQueue` drops it
     * (it records what `defineQueue` declared in `package.json`
     * `lunora.queueTuning`). The gaps that remain: a field changed by hand to
     * another value than the declared one is
     * kept when the declaration drops it, so a hand-set DLQ still reads
     * `false` here; a `--env` deploy retunes the `env.<name>` consumers but
     * never writes their `dead_letter_queue`, which that block names itself;
     * and a bare `wrangler deploy` over a hand-edited consumer can disagree
     * too. Nothing on this side can see any of it.
     */
    deadLettered: boolean;
    /** Handler error message when `outcome` is `error`; absent otherwise. */
    error?: string;
    /** The `lunora/queues.ts` export name that consumed it. */
    exportName: string;
    /** The delivered message id (`message.id`). */
    messageId: string;
    /** How the handler disposed of the message this attempt. */
    outcome: QueueMessageOutcome;
    /** The stable wrangler queue name the batch was delivered from (`batch.queue`). */
    queue: string;
    /** Original message timestamp in epoch-ms (`message.timestamp`). */
    timestamp: number;
}

/**
 * Persists a batch of consumed messages. The codegen worker wires this to POST the
 * batch to the root shard's `recordQueueMessage` admin RPC (the dev queue catcher).
 * Best-effort by contract: {@link dispatchQueueBatch} swallows a rejection so a
 * capture failure never changes delivery semantics.
 */
type QueueCaptureSink = (messages: CapturedQueueMessage[]) => Promise<void> | void;

interface DispatchOptions {
    /**
     * Optional capture sink. When set, every message's final disposition is
     * turned into a record and handed to this sink after the handler runs.
     * Omitted in production unless queue capture is enabled, so a consumer pays
     * no record-building or sink cost by default. Delivery semantics — including
     * poison-message isolation — do not depend on it.
     */
    capture?: QueueCaptureSink;
    /** Worker `env`, forwarded to the queue run context. */
    env: Record<string, unknown>;
    /** Injectable fetch for the `ctx.run` dispatcher (tests). */
    fetchImpl?: typeof fetch;

    /**
     * Set while the deployment is paused: no handler runs, and every message is
     * held for this many seconds instead. See {@link holdBatch}.
     */
    holdSeconds?: number;
    /** The runtime's shard-forwarding live publisher, handed to the handler as `ctx.live`. */
    live?: QueueLivePublisher;

    /**
     * W3C `traceparent` of the consumer invocation's own trace, supplied by the
     * runtime's `queue()` entry. Forwarded on every `ctx.run` dispatch so the
     * functions a handler calls are CHILDREN of the queue span instead of a set of
     * unrelated root traces. Absent (a hand-built dispatch, a unit test) keeps the
     * prior behaviour: the callee mints its own trace.
     */
    traceparent?: string;
}

/** The queue's retry budget: its declared `maxRetries`, or Cloudflare's default when the export leaves it unset. */
const declaredMaxRetries = (entry: QueueRegistryEntry): number =>
    typeof entry.definition.maxRetries === "number" ? entry.definition.maxRetries : DEFAULT_QUEUE_MAX_RETRIES;

/** Coerce a `Message.timestamp` (a `Date`, or a number/string in test doubles) to epoch-ms. */
const timestampToMs = (value: unknown): number => {
    if (value instanceof Date) {
        return value.getTime();
    }

    const asNumber = typeof value === "number" ? value : Number(value);

    return Number.isFinite(asNumber) ? asNumber : 0;
};

/**
 * A batch wrapped so each message's `ack`/`retry` (and the batch-wide
 * `ackAll`/`retryAll`) records its disposition before delegating to the real
 * method. Returned alongside the disposition map and the original messages so the
 * caller can compute per-message outcomes once the handler settles.
 */
interface CaptureHarness {
    dispositions: Map<MessageLike, QueueMessageOutcome>;
    originals: ReadonlyArray<MessageLike>;

    /**
     * Messages whose body failed the queue's `schema` and were settled before the
     * handler ran, with the reason they record. They are not in `wrappedBatch`.
     */
    rejected: Map<MessageLike, Exclude<BodyVerdict, { kind: "valid" }>>;
    /** Messages {@link resolveDeclinedBatch} re-enqueued as a delayed copy and acked. */
    requeued: Set<MessageLike>;
    /** Each original's {@link MessageView}. */
    views: Map<MessageLike, MessageView>;
    wrappedBatch: QueueMessageBatch;
}

/**
 * A message as the handler sees it. For a re-enqueued copy that is the message
 * it replaces: its `id` and `body` come from the authenticated envelope
 * (`requeue-envelope.ts`), so `message.run` derives the same dedup ids and a
 * call the declined delivery was waiting on is served from the replay cache,
 * not applied twice. Every other message, including one whose body merely
 * LOOKS like an envelope, keeps the broker's id and its own body.
 */
interface MessageView {
    body: unknown;
    id: string;
    /** `true` for a re-enqueued copy, which is never re-enqueued again. */
    requeued: boolean;
}

/** The {@link MessageView} of `message`; `secret` is the admin token the envelope's MAC is keyed by. */
const viewOf = async (message: MessageLike, secret: string | undefined): Promise<MessageView> => {
    const copy = await openRequeue(secret, message.body).catch(() => undefined);

    return copy === undefined ? { body: message.body, id: message.id, requeued: false } : { ...copy, requeued: true };
};

/** The admin token on `env`, which keys the requeue MAC; `undefined` when unset. */
const requeueSecret = (env: Record<string, unknown>): string | undefined => {
    const token = env["LUNORA_ADMIN_TOKEN"];

    return typeof token === "string" && token.length > 0 ? token : undefined;
};

/**
 * A `ctx.run` pinned to one message. Every call it makes carries two ids:
 * `messageId`, that message's id, so a deterministic dispatch failure comes
 * back attributed to it (see {@link resolveAttributedFailure}) and only that
 * message is taken out of the batch; and `dedupId`, `<messageId>#<n>` with `n`
 * counting THIS message's calls in order, so a redelivery applies each call
 * exactly once.
 *
 * The two must not be the same value. The shard's dedup table is keyed
 * `(identity, mutationId)` with no function path in it, and every
 * server-initiated dispatch shares the `"system:"` identity — so pinning one
 * id onto every call would make `m.run(chargeCustomer)` followed by
 * `m.run(sendReceipt)` collide: the second would return the first's cached
 * result and never execute. The per-call counter is what keeps them distinct.
 *
 * The counter restarts at 1 for every delivery (this closure is built per
 * message per dispatch), which is exactly the property dedup needs: a
 * redelivered handler replays from the start, so its first call reproduces
 * `#1` and dedups against its own first-run result. That assumes the handler
 * issues its `run` calls in a deterministic ORDER — already an at-least-once
 * replay assumption; a handler that branches nondeterministically must pass
 * its own stable `dedupId`.
 *
 * The pin wins over caller-supplied options — the whole point of `message.run`
 * is that a handler never has to know either option exists.
 */
const pinRunToMessage = (run: DispatchRunFunction, messageId: string): DispatchRunFunction => {
    let callCount = 0;

    return <F extends FunctionReference>(function_: F, arguments_?: ArgsOf<F>, options?: RunFunctionOptions): Promise<unknown> => {
        callCount += 1;

        return run(function_, arguments_, { ...options, dedupId: `${messageId}#${String(callCount)}`, messageId });
    };
};

/**
 * Wrap one message so `ack`/`retry` record their disposition (keyed by the
 * REAL, un-proxied `message` — the same key {@link buildCaptureRecords} looks
 * up against `harness.originals`) before delegating to the real method. Every
 * OTHER property — `attempts`/`body`/`id`/`timestamp`, and anything a real
 * workerd `Message` carries beyond the four the structural `MessageLike` type
 * declares — forwards through `Reflect.get`, so an undeclared property reads
 * its real value under capture exactly like it would with capture off.
 *
 * A `Proxy` over `message` (not a rebuilt object literal, and not
 * `Object.create(message)`) is required for that "anything else" case: a
 * hand-picked property list is exactly the bug this fixes, and
 * `Object.create` can't fix the same problem because an inherited accessor
 * looked up through a prototype chain still runs with the WRAPPER as `this`.
 * The `get` trap sidesteps that by pinning the receiver to `message` itself —
 * a workerd `Message` is a host object, and an accessor invoked with a
 * non-genuine `this` can throw ("illegal invocation") — so every forwarded
 * read runs against the real instance, never the proxy.
 *
 * The wrapper also ADDS `run` — {@link pinRunToMessage} over the run context's
 * dispatcher — which is what a handler calls instead of `ctx.run` to get
 * per-message failure attribution for free. `id` and `body` answer from the
 * message's {@link MessageView}, which differs from the real ones only for a
 * re-enqueued copy.
 */
const wrapMessage = (message: MessageLike, view: MessageView, dispositions: Map<MessageLike, QueueMessageOutcome>, run: DispatchRunFunction): QueueMessage => {
    const pinnedRun = pinRunToMessage(run, view.id);

    return new Proxy(message, {
        get: (target, property): unknown => {
            if (property === "id") {
                return view.id;
            }

            if (property === "body") {
                return view.body;
            }

            if (property === "ack") {
                return (): void => {
                    dispositions.set(target, "ack");
                    target.ack();
                };
            }

            if (property === "retry") {
                return (options?: QueueRetryOptions): void => {
                    dispositions.set(target, "retry");
                    target.retry(options);
                };
            }

            if (property === "run") {
                return pinnedRun;
            }

            return Reflect.get(target, property, target);
        },
    }) as QueueMessage;
};

/**
 * Wrap the batch itself, same rationale as {@link wrapMessage}: `ackAll` /
 * `retryAll` observe the disposition fill and `messages` answers with the
 * WRAPPED messages (so a handler iterating `batch.messages` gets instrumented
 * ones), but `queue` and any other property the real `MessageBatch` carries
 * forward through `Reflect.get` against the real batch.
 */
const wrapBatch = (
    batch: MessageBatchLike,
    wrappedMessages: ReadonlyArray<QueueMessage>,
    fillUndecided: (outcome: QueueMessageOutcome) => void,
    rejected: ReadonlyMap<MessageLike, unknown>,
): QueueMessageBatch =>
    new Proxy(batch, {
        get: (target, property): unknown => {
            // The real `ackAll` / `retryAll` would overwrite the disposition of a
            // message rejected before the handler ran (an ack turned into a retry,
            // so a body that can never pass is redelivered until it dead-letters),
            // so with any rejected message they go one message at a time.
            if (property === "ackAll") {
                return (): void => {
                    fillUndecided("ack");

                    if (rejected.size === 0) {
                        target.ackAll();

                        return;
                    }

                    for (const message of batch.messages) {
                        if (!rejected.has(message)) {
                            message.ack();
                        }
                    }
                };
            }

            if (property === "retryAll") {
                return (options?: QueueRetryOptions): void => {
                    fillUndecided("retry");

                    if (rejected.size === 0) {
                        target.retryAll(options);

                        return;
                    }

                    for (const message of batch.messages) {
                        if (!rejected.has(message)) {
                            message.retry(options);
                        }
                    }
                };
            }

            if (property === "messages") {
                return wrappedMessages;
            }

            return Reflect.get(target, property, target);
        },
    }) as QueueMessageBatch;

/**
 * Settle a message whose body failed the queue's `schema` before the handler
 * sees it. Cloudflare Queues has no per-message dead-letter call, so a body that
 * can never pass is acked and logged (the same terminal drop as an attributed
 * dispatch failure), not retried into an exhausted budget that takes its batch
 * mates' retries with it. A validator that THREW is a defect in the schema, not a
 * verdict on the body, so that message is retried instead. The log carries only
 * the issue count (or that `validate` threw): a validator's messages and paths can
 * quote the body.
 */
const settleRejected = (
    message: MessageLike,
    view: MessageView,
    verdict: Exclude<BodyVerdict, { kind: "valid" }>,
    dispositions: Map<MessageLike, QueueMessageOutcome>,
    queue: string,
    entry: QueueRegistryEntry,
): void => {
    const where = `@lunora/queue: queue "${queue}" (${entry.exportName}): message ${view.id}`;

    if (verdict.kind === "invalid") {
        dispositions.set(message, "ack");
        // eslint-disable-next-line no-console -- last-resort operator signal for a dropped message; there is no injected logger on the dispatch path
        console.error(`${where} dropped: its body does not match the queue's schema (${verdict.safe}). It was acked, not retried, and is not dead-lettered.`);
        message.ack();

        return;
    }

    dispositions.set(message, "retry");
    // eslint-disable-next-line no-console -- last-resort operator signal; there is no injected logger on the dispatch path
    console.error(`${where} will be retried: ${verdict.safe} while validating it.`);
    message.retry();
};

/**
 * Build a {@link CaptureHarness} over `batch`. Message and batch objects are
 * wrapped (not mutated) because a real workerd `Message`/`MessageBatch` is a
 * non-extensible host object — reassigning `message.ack` would throw.
 */
const instrumentBatch = async (
    batch: MessageBatchLike,
    run: DispatchRunFunction,
    secret: string | undefined,
    entry: QueueRegistryEntry,
    queue: string,
): Promise<CaptureHarness> => {
    const dispositions = new Map<MessageLike, QueueMessageOutcome>();
    const originals = batch.messages;
    const views = new Map<MessageLike, MessageView>();
    const rejected = new Map<MessageLike, Exclude<BodyVerdict, { kind: "valid" }>>();
    // A subscription declares no schema of its own: its topic's applies.
    const schema = entry.definition.schema ?? ("topic" in entry.definition ? (entry.definition as SubscriptionDefinition).topic.schema : undefined);

    const wrappedMessages: QueueMessage[] = [];

    for (const message of originals) {
        // eslint-disable-next-line no-await-in-loop -- one MAC check per message, in batch order; batches are at most 100
        const view = await viewOf(message, secret);

        views.set(message, view);

        // The schema runs over the body as sent, after any requeue envelope is
        // opened: a requeued copy is the original message, and is held to the same
        // contract. The handler gets the schema's output; capture keeps the raw body.
        // eslint-disable-next-line no-await-in-loop -- in batch order, like the MAC check above
        const verdict = schema === undefined ? undefined : await checkBody(schema, view.body);

        if (verdict === undefined || verdict.kind === "valid") {
            wrappedMessages.push(wrapMessage(message, verdict === undefined ? view : { ...view, body: verdict.value }, dispositions, run));

            continue;
        }

        rejected.set(message, verdict);
        settleRejected(message, view, verdict, dispositions, queue, entry);
    }

    /** Fill the disposition for every message the handler didn't explicitly decide. */
    const fillUndecided = (outcome: QueueMessageOutcome): void => {
        for (const message of originals) {
            if (!dispositions.has(message)) {
                dispositions.set(message, outcome);
            }
        }
    };

    const wrappedBatch = wrapBatch(batch, wrappedMessages, fillUndecided, rejected);

    return { dispositions, originals, rejected, requeued: new Set(), views, wrappedBatch };
};

/** `message`'s {@link MessageView}; every original has one, built before the handler runs. */
const viewIn = (harness: CaptureHarness, message: MessageLike): MessageView =>
    harness.views.get(message) ?? { body: message.body, id: message.id, requeued: false };

/** The id `message.run` pinned for `message`: its own, or for a re-enqueued copy the one it replaces. */
const idOf = (harness: CaptureHarness, message: MessageLike): string => viewIn(harness, message).id;

/** Best-effort human-readable message for a thrown value that may not be an `Error`. */
const describeThrownError = (handlerError: unknown): string => {
    if (handlerError instanceof Error) {
        return handlerError.message;
    }

    if (typeof handlerError === "string") {
        return handlerError;
    }

    if (handlerError !== null && typeof handlerError === "object") {
        try {
            return JSON.stringify(handlerError);
        } catch {
            // A cyclic (or BigInt-bearing) thrown object can't be JSON-encoded, and
            // its default `String()` is a useless `[object Object]`. Return a fixed
            // diagnostic rather than letting the describe step throw — that throw
            // would replace the handler's original error and skip the capture
            // epilogue below.
            return "[unserializable thrown value]";
        }
    }

    return String(handlerError);
};

/**
 * Resolve each message's final {@link QueueMessageOutcome} and build the capture
 * records — the ONE place an outcome is decided, so nothing downstream has to
 * patch a record after the fact. `attributed`, when set, is the single message a
 * deterministic dispatch failure was scoped to: it was physically acked (see
 * {@link resolveAttributedBatch}) but it FAILED, so it records `error` — that is
 * what tells an operator about it now that it no longer lands in the DLQ — and
 * it is never `deadLettered`, since an acked message is not redelivered at all.
 * For every other message an explicit `ack`/`retry` wins; an undecided message
 * is an implicit `ack` on a clean return, or `error` when the handler threw
 * (workerd retries the whole batch). `deadLettered` flags a non-ack disposition
 * that exhausted the queue's `maxRetries` AND has somewhere to land: with no
 * `deadLetterQueue` configured Cloudflare simply DELETES the exhausted message,
 * so claiming it was dead-lettered sends an operator hunting through a queue
 * that does not exist for a message that no longer exists anywhere. Nor is a
 * message {@link resolveDeclinedBatch} re-enqueued: it records `retry`, since
 * its delayed copy is what gets redelivered. A copy records under the id and
 * body of the message it replaces.
 */
const buildCaptureRecords = (
    harness: CaptureHarness,
    entry: QueueRegistryEntry,
    queue: string,
    threw: boolean,
    handlerError: unknown,
    attributed: MessageLike | undefined,
): CapturedQueueMessage[] => {
    const errorMessage = threw ? describeThrownError(handlerError) : undefined;
    const maxRetries = declaredMaxRetries(entry);
    // What a message the handler never decided settles as: `error` when the
    // handler threw (the batch is retried by workerd, but the handler signalled
    // failure), else workerd's implicit ack-on-success.
    const undecided: QueueMessageOutcome = threw ? "error" : "ack";
    // A message only reaches a dead-letter queue if the queue declares one.
    const hasDeadLetterQueue = typeof entry.definition.deadLetterQueue === "string" && entry.definition.deadLetterQueue.length > 0;

    return harness.originals.map((message): CapturedQueueMessage => {
        const isAttributed = message === attributed;
        const rejection = harness.rejected.get(message);
        const decided = harness.dispositions.get(message);
        const outcome: QueueMessageOutcome = isAttributed ? "error" : (decided ?? undecided);
        const attempts = typeof message.attempts === "number" ? message.attempts : 1;
        const view = viewIn(harness, message);

        if (rejection !== undefined) {
            // A throwing validator is retried like any other retry; only an invalid body is acked and dropped.
            const retried = rejection.kind === "threw";

            return {
                attempts,
                body: view.body,
                deadLettered: retried && hasDeadLetterQueue && attempts > maxRetries,
                error: retried ? rejection.safe : `body does not match the queue's schema: ${rejection.safe}`,
                exportName: entry.exportName,
                messageId: view.id,
                outcome: retried ? "retry" : "error",
                queue,
                timestamp: timestampToMs(message.timestamp),
            };
        }

        return {
            attempts,
            body: view.body,
            deadLettered: hasDeadLetterQueue && !isAttributed && !harness.requeued.has(message) && outcome !== "ack" && attempts > maxRetries,
            error: outcome === "error" ? errorMessage : undefined,
            exportName: entry.exportName,
            messageId: view.id,
            outcome,
            queue,
            timestamp: timestampToMs(message.timestamp),
        };
    });
};

/**
 * When the handler threw a deterministic dispatch failure (400/403/404/422 —
 * see `isDeterministicDispatchFailure`) that is scoped to one message, resolve
 * which message it belongs to — so the caller can ack just that one instead of
 * retrying the whole batch. A call made through `message.run(...)` is scoped
 * automatically ({@link pinRunToMessage}); a bare `ctx.run(fn, args)` is not,
 * unless the handler passes `{ messageId }` itself.
 * Returns `undefined` for every other case: a non-deterministic failure, a
 * deterministic failure with no `messageId` (the handler didn't scope its
 * call — guessing which message it belongs to is unsafe, see plan 338 §1a),
 * an unrecognized `messageId`, or a message the handler already explicitly
 * acked/retried (never override a decision it actually made).
 */
const resolveAttributedFailure = (harness: CaptureHarness, threw: boolean, handlerError: unknown): MessageLike | undefined => {
    if (!threw || !isDeterministicDispatchFailure(handlerError)) {
        return undefined;
    }

    const dispatchMessageId = getDispatchMessageId(handlerError);

    if (dispatchMessageId === undefined) {
        return undefined;
    }

    const message = harness.originals.find((candidate) => idOf(harness, candidate) === dispatchMessageId);

    if (message === undefined || harness.dispositions.has(message)) {
        return undefined;
    }

    return message;
};

/**
 * Ack `attributed` (the one message the failure belongs to) and explicitly
 * retry every OTHER still-undecided message in `harness.originals`. The
 * handler's throw cut its loop short before it necessarily reached every
 * message (see §1a's "adjacent read and call" shape) — a message it never
 * got to is not "successful", so it must be redelivered, not implicitly acked
 * once `dispatchQueueBatch` stops rethrowing. A message the handler already
 * explicitly acked/retried keeps that decision untouched.
 *
 * This settles PHYSICAL delivery only; what each message RECORDS is decided in
 * {@link buildCaptureRecords}, which is why the ack here leaves no disposition
 * behind: the attributed message is acked but records `error`, and that
 * divergence lives in one place rather than being patched onto a built record.
 */
const resolveAttributedBatch = (harness: CaptureHarness, attributed: MessageLike): void => {
    attributed.ack();

    for (const candidate of harness.originals) {
        if (candidate !== attributed && !harness.dispositions.has(candidate)) {
            harness.dispositions.set(candidate, "retry");
            candidate.retry();
        }
    }
};

/**
 * Settle a batch whose handler threw a `409 DISPATCH_IN_PROGRESS` decline: the
 * message's own earlier delivery is still running the call on the shard.
 *
 * Rethrowing it — what every other retryable failure gets — redelivers the
 * batch at the queue's `retry_delay`, which codegen leaves at Cloudflare's
 * default of zero. The redelivery meets the same live claim, so a `maxRetries:
 * 3` queue spent its whole budget on declines within seconds of a slow action
 * (a `ctx.run` gives up after 30s while the shard keeps running it) and then
 * dropped the message, or dead-lettered it, while that action was still going.
 *
 * Cloudflare Queues has no uncounted retry, so a decline still costs one
 * attempt. What this bounds is how MANY: the declined message is retried past
 * the claim ceiling (`@lunora/dispatch`'s `retryDeclinedMessage`, the policy the
 * scheduler's queue workpool shares), by which point the claim cannot still
 * stand, so one claim costs at most one attempt. The next delivery is then
 * served the finished call from the replay cache, or runs it if the first
 * attempt died. It is never acked, so at-least-once holds.
 *
 * A decline scoped to one message (`message.run` scopes every call) delays just
 * that one and retries the handler's other undecided messages normally. A
 * decline from a bare `ctx.run` carrying its own `dedupId` names no message, so
 * every undecided message waits the ceiling out. A message the handler already
 * acked or retried keeps its decision.
 *
 * A decline on a message's LAST delivery cannot be retried: the broker would
 * dead-letter or drop it with the call still running. That message is sent
 * back to its own queue through {@link QueueRegistryEntry.binding} as a copy
 * delayed past the ceiling, with a fresh attempt budget, and the original is
 * acked only once the send resolved. The copy wraps the original id and body
 * in an envelope MAC'd with the admin token (`requeue-envelope.ts`), so its
 * `message.run` calls carry the same dedup ids and the declined call is
 * replayed, not re-applied, while a body that merely imitates the envelope
 * cannot claim an id. A copy is never re-enqueued again, so a call that is
 * slow forever cannot loop the message forever; its own last-delivery decline
 * is dead-lettered or dropped and logged, as is every such decline on a
 * registry entry without a binding, with no admin token, or whose copy would
 * be too large or has no wire encoding.
 */
const resolveDeclinedBatch = async (
    harness: CaptureHarness,
    handlerError: unknown,
    entry: QueueRegistryEntry,
    queue: string,
    env: Record<string, unknown>,
): Promise<void> => {
    const secret = requeueSecret(env);
    const declinedId = getDispatchMessageId(handlerError);
    const scoped = harness.originals.find((candidate) => idOf(harness, candidate) === declinedId && !harness.dispositions.has(candidate));
    const where = `@lunora/queue: queue "${queue}" (${entry.exportName})`;
    const producer = entry.binding === undefined ? undefined : (env[entry.binding] as QueueBindingLike | undefined);
    const delayed: MessageLike[] = [];

    for (const candidate of harness.originals) {
        if (harness.dispositions.has(candidate)) {
            continue;
        }

        harness.dispositions.set(candidate, "retry");

        if (scoped !== undefined && candidate !== scoped) {
            candidate.retry();

            continue;
        }

        delayed.push(candidate);
    }

    await Promise.all(
        delayed.map(async (candidate) => {
            const view = viewIn(harness, candidate);
            // No admin token, no MAC: without one a copy could not be told apart
            // from a forged envelope on the way back in, so it is not sent.
            const requeue =
                typeof producer?.send !== "function" || view.requeued || secret === undefined
                    ? undefined
                    : async (delaySeconds: number): Promise<void> => {
                          // `json`: the envelope is JSON text by construction, whatever
                          // content type the original was sent with.
                          await producer.send(await sealRequeue(secret, view.id, view.body), { contentType: "json", delaySeconds });
                      };

            if ((await retryDeclinedMessage(candidate, { maxRetries: declaredMaxRetries(entry), requeue, where })) === "requeued") {
                harness.requeued.add(candidate);
            }
        }),
    );
};

/** Send the fresh copy of `message`; answers why it could not, or `undefined` once it was sent. */
const sendHeldCopy = async (
    message: MessageLike,
    producer: QueueBindingLike | undefined,
    secret: string | undefined,
    holdSeconds: number,
): Promise<string | undefined> => {
    if (typeof producer?.send !== "function" || secret === undefined) {
        return "it has no producer binding or no admin token to seal a copy with";
    }

    try {
        const view = await viewOf(message, secret);

        await producer.send(await sealRequeue(secret, view.id, view.body), { contentType: "json", delaySeconds: holdSeconds });

        return undefined;
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
};

/**
 * Hold a batch back while the deployment is paused. A plain `retry` would spend
 * one of the message's delivery attempts per hold, so a pause longer than
 * `max_retries` times the delay would dead-letter work that never ran. Instead
 * each message goes back to its own queue as a delayed copy with a fresh attempt
 * budget (the envelope of {@link resolveDeclinedBatch}, so its id and body
 * survive), and the original is acked only once the copy was sent. A message
 * that cannot be copied (no producer binding, no admin token, a failed or
 * oversized send) is retried with the delay instead: it spends an attempt, but
 * is never lost, and the reason is logged.
 */
const holdBatch = async (batch: MessageBatchLike, entry: QueueRegistryEntry, env: Record<string, unknown>, holdSeconds: number): Promise<void> => {
    const secret = requeueSecret(env);
    const producer = entry.binding === undefined ? undefined : (env[entry.binding] as QueueBindingLike | undefined);

    await Promise.all(
        batch.messages.map(async (message) => {
            const failure = await sendHeldCopy(message, producer, secret, holdSeconds);

            if (failure === undefined) {
                message.ack();

                return;
            }

            // eslint-disable-next-line no-console -- last-resort operator signal; there is no injected logger on the dispatch path
            console.error(
                `@lunora/queue: queue "${batch.queue}" (${entry.exportName}): message ${message.id} is held with a delayed retry because a fresh copy could not be sent (${failure}); it spends a delivery attempt.`,
            );
            message.retry({ delaySeconds: holdSeconds });
        }),
    );
};

/** The registry entry for `batch.queue`; throws a directed error when none is declared. */
const findRegistryEntry = (batch: MessageBatchLike, registry: QueueRegistry): QueueRegistryEntry => {
    // Guard the lookup with `Object.hasOwn`: the registry is an ordinary object
    // literal emitted by codegen, so a batch delivered from an undeclared queue
    // named `constructor` / `toString` / `hasOwnProperty` (all valid wrangler
    // queue names) would otherwise resolve an inherited Object.prototype member
    // instead of `undefined` and skip the directed error below (mirrors the
    // null-prototype/`Object.hasOwn` hardening on the producer map in create-queues.ts).
    const entry = Object.hasOwn(registry, batch.queue) ? registry[batch.queue] : undefined;

    if (entry === undefined) {
        const known = Object.keys(registry);
        const suffix = known.length === 0 ? "no push queues are declared" : `known push queues: ${known.join(", ")}`;

        throw new LunoraError(
            "INTERNAL",
            `@lunora/queue: received a batch for queue "${batch.queue}" but no push handler is registered (${suffix}). Likely causes: the queue is declared \`pull\`, a renamed per-environment queue has no wrangler.jsonc producer with the declared binding, or codegen was not rerun.`,
        );
    }

    return entry;
};

/**
 * Look up the handler for `batch.queue` and invoke it with a fresh
 * `QueueRunContext`. Throws a directed error when no push handler is registered
 * for the delivered queue (a misconfiguration — the consumer was declared
 * `pull`, or the queue name drifted from the `defineQueue` export). The
 * registry already carries every per-environment name wrangler.jsonc maps to a
 * declared producer binding (see codegen's `emitQueues`), so the lookup stays exact.
 */
const dispatchQueueBatch = async (batch: MessageBatchLike, registry: QueueRegistry, options: DispatchOptions): Promise<void> => {
    const entry = findRegistryEntry(batch, registry);

    if (options.holdSeconds !== undefined) {
        await holdBatch(batch, entry, options.env, options.holdSeconds);

        return;
    }

    const { handler } = entry.definition;

    if (typeof handler !== "function") {
        throw new TypeError(`@lunora/queue: queue "${batch.queue}" (${entry.exportName}) has no push handler — it is declared as a pull consumer`);
    }

    const context = createQueueRunContext({
        env: options.env,
        exportName: entry.exportName,
        fetchImpl: options.fetchImpl,
        ...(options.traceparent === undefined ? {} : { traceparent: options.traceparent }),
        live: options.live,
    });
    // Always instrumented, capture sink or not: the wrapper is what gives each
    // message its pinned `run`, and poison-message isolation is a DELIVERY
    // property — gating it on the dev capture sink left it inert in production,
    // where a single bad message still took its whole batch down with it.
    const harness = await instrumentBatch(batch, context.run, requeueSecret(options.env), entry, batch.queue);
    // A separate flag, not `handlerError !== undefined`: a handler can throw a
    // falsy/undefined value (`throw undefined`, `Promise.reject()`), which must
    // still record `error` and re-throw — testing the captured value would
    // mis-read those as a clean return.
    let threw = false;
    let handlerError: unknown;

    try {
        // Every message rejected: nothing is left for the handler to do.
        if (harness.rejected.size < harness.originals.length || harness.originals.length === 0) {
            await handler(context, harness.wrappedBatch);
        }
    } catch (error) {
        threw = true;
        handlerError = error;
    }

    // A failure attributed to one message is that message's problem, not the
    // rest of the batch's: ack JUST it (and retry every other undecided
    // message, so an unprocessed one is redelivered rather than lost — see
    // resolveAttributedBatch) instead of the whole-batch rethrow below. Every
    // other case (see resolveAttributedFailure) stays unattributed and falls
    // through unchanged.
    const attributed = resolveAttributedFailure(harness, threw, handlerError);

    if (attributed !== undefined) {
        resolveAttributedBatch(harness, attributed);

        // Always log the drop. The ack above is terminal — no retry, no DLQ, no
        // redelivery — and the capture record that describes it is only built
        // when `options.capture` is wired, which needs an explicit
        // `LUNORA_QUEUE_CAPTURE=1` or a dev-shaped `WORKER_ENV`. Without this
        // line a production deployment discards the message with no signal
        // anywhere: a rotated admin token silently stops the receipts and
        // nothing says so.
        //
        // This is the ONLY disposition that reaches here: `resolveAttributedFailure`
        // returns a message for a deterministic dispatch failure (400/403/404/422)
        // and nothing else. Retry exhaustion never reaches this line — the broker
        // owns that, and it dead-letters rather than acking — so the message names
        // which of the two happened instead of sending an operator to a DLQ that
        // will never hold it.
        //
        // Routed through `toErrorBody` for the same reason every other
        // error-to-output path in the repo is: this error is rebuilt from a
        // dispatch RESPONSE, and an unparseable body becomes an internal-coded
        // error carrying that body verbatim (see `toDispatchError`'s fallback).
        // Logging the raw value would put an upstream 4xx's response text — a
        // token, a SQL fragment, an internal identifier — into the Workers log.
        // A developer-facing code keeps its message; an internal one is redacted to
        // its code, which together with the message id, queue and export name is
        // what actually locates the failure.
        const { body, status } = toErrorBody(handlerError, { redactedMessage: "internal error" });

        // eslint-disable-next-line no-console -- last-resort operator signal for a dropped message; there is no injected logger on the dispatch path
        console.error(
            `@lunora/queue: dropped message ${idOf(harness, attributed)} on queue "${batch.queue}" (${entry.exportName}) — a dispatch it made failed with a deterministic ${String(status)} (${body.code}: ${body.message}), so it was acked, not retried. Its retries are NOT exhausted and it is not dead-lettered — it will never be redelivered.`,
        );
    }

    // A decline is not a failure of the call (see resolveDeclinedBatch). It is
    // never deterministic, so it cannot also have been attributed above.
    const declined = threw && isDispatchDecline(handlerError);

    if (declined) {
        await resolveDeclinedBatch(harness, handlerError, entry, batch.queue, options.env);
    }

    // `threw` stays truthful (the handler DID fail, and the records say so);
    // whether the failure propagates is a separate question, and an attributed
    // one does not — the attributed message is acked and every other message
    // has an explicit disposition, so there is nothing left for workerd to
    // redeliver the batch for. A declined batch is likewise fully settled.
    const rethrow = threw && attributed === undefined && !declined;

    if (options.capture !== undefined) {
        // Best-effort by contract: build the records AND run the sink inside one guard
        // so nothing on the capture path can change delivery semantics. If reading a
        // host message or encoding a record throws, a clean batch must still resolve
        // (else workerd re-delivers an already-acked batch) and a failed batch must
        // still re-throw the handler's ORIGINAL value below — never the capture error.
        try {
            await options.capture(buildCaptureRecords(harness, entry, batch.queue, threw, handlerError, attributed));
        } catch (captureError) {
            // Best-effort by contract: never let a capture failure change delivery
            // semantics (see above). But silent-by-contract for the observability
            // feature itself is a DX bug — a stale admin token or shard error would
            // leave the studio Queues panel empty with no diagnostic anywhere — so
            // log it (delivery is unaffected: the handler-error re-throw is below).
            // eslint-disable-next-line no-console -- last-resort diagnostic for a swallowed capture-sink failure; no injected logger on the dispatch path
            console.warn("@lunora/queue: capture sink failed (delivery unaffected):", captureError);
        }
    }

    // Preserve workerd's retry-on-throw: re-throw the handler's original value
    // verbatim after capturing. (`handlerError` is `unknown`, which `only-throw-error`
    // permits, so no disable directive is needed.)
    if (rethrow) {
        throw handlerError;
    }
};

export type { CapturedQueueMessage, DispatchOptions, QueueCaptureSink, QueueRegistry, QueueRegistryEntry };
export { dispatchQueueBatch };
