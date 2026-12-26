import { LunoraError } from "@lunora/errors";
import { decodeWire, encodeWire } from "@lunora/wire";

import { newHeldQueueId } from "../../../shared/held-call-id";
import { holdUntilCommit, isHoldingCalls } from "./deferred-schedules";

/**
 * `ctx.queues.<name>.send` (and `ctx.topics.<name>.publish`, which uses the same
 * bindings) inside a mutation, held until the transaction commits.
 *
 * A queue binding sends the moment it is called, so a mutation that threw after a
 * send had told a consumer about rows that were never written. The held send rides
 * the window `ctx.scheduler` opens, and the same outbox: see `deferred-schedules.ts`
 * for why a buffer alone would lose the message when the isolate dies after the
 * commit. A queue delivers at least once, so a retry of a send whose answer was
 * lost is a duplicate the consumer already has to expect.
 *
 * It wraps the BINDING, below `@lunora/queue`'s producer, so a declared schema, the
 * batch cap and the delay ceiling still refuse a bad message inside the transaction.
 */

/** The slice of a Cloudflare `Queue` producer binding this wraps. */
interface QueueBindingLike {
    send: (body: unknown, options?: QueueSendOptions) => Promise<unknown>;
    sendBatch: (messages: Iterable<QueueSendRequest>, options?: { delaySeconds?: number }) => Promise<unknown>;
}

interface QueueSendOptions {
    contentType?: string;
    delaySeconds?: number;
}

interface QueueSendRequest extends QueueSendOptions {
    body: unknown;
}

/**
 * Cloudflare's ceilings on one message and one batch, which count 1 KB as 1000 bytes. The platform refuses a larger
 * one, but for a held send that refusal would come after the commit, for a message
 * no retry can deliver.
 */
const MAX_MESSAGE_BYTES = 128_000;
const MAX_BATCH_BYTES = 256_000;

const encoder = new TextEncoder();

const invalidBody = (label: string, problem: string, cause?: unknown): LunoraError =>
    new LunoraError("VALIDATION_ERROR", `@lunora/queue: ${label} ${problem}`, { cause });

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

interface HeldBody {
    /** `undefined` for `v8`, whose encoded size only the platform knows. */
    bytes: number | undefined;
    wire: unknown;
}

const holdBytes = (label: string, body: unknown): HeldBody => {
    if (!(body instanceof ArrayBuffer) && !ArrayBuffer.isView(body)) {
        throw invalidBody(label, 'body must be an ArrayBuffer or an ArrayBufferView for the content type "bytes"');
    }

    return { bytes: body.byteLength, wire: encodeWire(body) };
};

const holdText = (label: string, body: unknown): HeldBody => {
    if (typeof body !== "string") {
        throw invalidBody(label, `body must be a string for the content type "text", got ${typeof body}`);
    }

    return { bytes: encoder.encode(body).byteLength, wire: body };
};

const holdV8 = (label: string, body: unknown): HeldBody => {
    try {
        // The clone is what `v8` serializes, and refuses what it refuses: the wire codec alone would drop a function.
        return { bytes: undefined, wire: encodeWire(structuredClone(body)) };
    } catch (error) {
        throw invalidBody(label, `body cannot be held until the mutation commits: ${messageOf(error)}. Send it from an action.`, error);
    }
};

const holdJson = (label: string, body: unknown): HeldBody => {
    let text: unknown;

    try {
        text = JSON.stringify(body);
    } catch (error) {
        throw invalidBody(label, `body is not JSON-serializable: ${messageOf(error)}`, error);
    }

    // `JSON.stringify` answers `undefined` for a bare `undefined` or a function.
    if (typeof text !== "string") {
        throw invalidBody(label, `body is not JSON-serializable: got ${typeof body}`);
    }

    return { bytes: encoder.encode(text).byteLength, wire: encodeWire(JSON.parse(text)) };
};

/**
 * The body as it is now, in a form the outbox can store. A binding serializes when it is called,
 * so a held body has to be fixed here: the handler may change the object before the commit.
 */
const holdBody = (label: string, body: unknown, contentType: string | undefined): HeldBody => {
    switch (contentType) {
        case "bytes": {
            return holdBytes(label, body);
        }
        case "text": {
            return holdText(label, body);
        }
        case "v8": {
            return holdV8(label, body);
        }
        default: {
            return holdJson(label, body);
        }
    }
};

const assertSize = (label: string, bytes: number, limit: number): void => {
    if (bytes > limit) {
        throw invalidBody(label, `is ${String(bytes)} bytes, over the Cloudflare Queues limit of ${String(limit)}`);
    }
};

const withDeferredSends = (binding: QueueBindingLike, name: string, scheduler: object): QueueBindingLike => {
    /** Hold one validated send; `messages` is always a list, and `batch` says which call replays it. */
    const hold = (messages: ReadonlyArray<QueueSendRequest>, batch: boolean, options: QueueSendOptions | undefined): void => {
        const label = `ctx.queues ${batch ? "sendBatch" : "send"} to "${name}"`;
        let total = 0;

        const held = messages.map(({ body, ...rest }) => {
            const { bytes = 0, wire } = holdBody(label, body, rest.contentType);

            assertSize(label, bytes, MAX_MESSAGE_BYTES);
            total += bytes;

            return { ...rest, body: wire };
        });

        assertSize(label, total, MAX_BATCH_BYTES);

        const envelope = { args: { batch, messages: held }, options: options === undefined ? undefined : { ...options }, target: name, when: Date.now() };

        holdUntilCommit(scheduler, newHeldQueueId(), envelope, async () => {
            const live = held.map((message) => {
                return { ...message, body: decodeWire(message.body) };
            });

            return batch ? binding.sendBatch(live, options) : binding.send(live[0]?.body, options);
        });
    };

    return {
        send: async (body, options) => {
            if (!isHoldingCalls(scheduler)) {
                return binding.send(body, options);
            }

            hold([{ body, contentType: options?.contentType }], false, options);

            return undefined;
        },
        sendBatch: async (messages, options) => {
            if (!isHoldingCalls(scheduler)) {
                return binding.sendBatch(messages, options);
            }

            hold([...messages], true, options);

            return undefined;
        },
    };
};

const isQueueBinding = (value: unknown): value is QueueBindingLike =>
    typeof value === "object" &&
    value !== null &&
    typeof (value as Partial<QueueBindingLike>).send === "function" &&
    typeof (value as Partial<QueueBindingLike>).sendBatch === "function";

/**
 * The Worker `env` with every queue binding wrapped so a send made while a transaction is open on
 * `scheduler` is held until it commits. Hand it to `createQueueContext` and `createTopicContext`.
 *
 * `scheduler` has to be the `withDeferredSchedules` facade of the same context, because its window
 * is the transaction. With an unwrapped one (a query's) every send goes straight through.
 */
const withDeferredQueueSends = (env: Record<string, unknown>, scheduler: object): Record<string, unknown> =>
    // An empty target rather than `env` itself: a proxy must answer a frozen property of its target with the original value.
    new Proxy(
        {},
        {
            get: (_target, name) => {
                const value = typeof name === "string" ? env[name] : undefined;

                return typeof name === "string" && isQueueBinding(value) ? withDeferredSends(value, name, scheduler) : value;
            },
        },
    );

export default withDeferredQueueSends;
