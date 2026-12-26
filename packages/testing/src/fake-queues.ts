/**
 * The recording `ctx.queues` the `lunoraTest` harness hands mutation and action
 * contexts. Each declared queue gets a recording producer binding, wrapped in
 * `@lunora/queue`'s own `createQueueContext` — so the batch cap, the delay ceiling and
 * the reserved-key check reject in a test exactly as they do in production, and
 * an undeclared name rejects naming the declared ones. Each body is recorded as
 * the consumer would decode it: encoded with its content type (Cloudflare's
 * default `json` unless the message names one) and decoded back, so a `Date`
 * arrives as its ISO string, a `BigInt` or a cycle rejects, and a body mutated
 * after sending does not rewrite the record. Encoded sizes are checked against
 * the platform's 128 KB message and 256 KB batch limits.
 *
 * The harness does not read a queue's configured content type (it lives in
 * wrangler config), so a queue set to `v8` or `text` in wrangler is recorded as
 * `json` unless the sending call names its own.
 */
import { deserialize, serialize } from "node:v8";

import { LunoraError } from "@lunora/errors";
import type { MessageSendRequestLike, QueueBindingLike, QueueContentType, Queues, QueueSendBatchOptions, QueueSendOptions } from "@lunora/queue";
import { createQueueContext } from "@lunora/queue";
import { withDeferredQueueSends } from "@lunora/server";

import { stubProxy, unavailable } from "./context-fakes";

/** One message a handler enqueued through `ctx.queues.<name>`, as the consumer decodes it. */
interface SentQueueMessage {
    body: unknown;
    contentType?: QueueContentType;
    delaySeconds?: number;
    /** The `lunora/queues.ts` export name the message was sent through. */
    queue: string;
}

/**
 * Inspect what handlers enqueued. As in production, a mutation's sends are
 * recorded once it commits, and a mutation that throws has sent nothing; an
 * action's are recorded at once. Nothing is consumed: a test asserts on the
 * messages and drives the consumer itself if it wants to.
 */
interface FakeQueueControls {
    /** Forget every recorded message. */
    clear: () => void;
    /** Recorded messages in send order, optionally only those sent to `queue`; an undeclared `queue` throws. */
    sent: (queue?: string) => SentQueueMessage[];
}

/** `ctx.queues`: codegen adds it to mutation and action contexts when `lunora/queues.ts` declares queues. */
interface QueueSurface {
    queues: Queues;
}

interface FakeQueues {
    controls: FakeQueueControls;
    /** The `ctx.queues` of a context whose `ctx.scheduler` is `scheduler`: a send waits for the transaction open on it. */
    surfacesFor: (scheduler: object) => QueueSurface;
}

const OPTION = "queues: [...]";

/** Cloudflare Queues' per-message and per-batch body ceilings, which count 1 KB as 1000 bytes. `@lunora/queue` leaves them to the platform, so the harness, standing in for it, enforces them. */
const MAX_MESSAGE_BYTES = 128_000;
const MAX_BATCH_BYTES = 256_000;

/** Cloudflare's content type when a message names none. */
const DEFAULT_CONTENT_TYPE: QueueContentType = "json";

const encoder = new TextEncoder();

/**
 * Encode `body` the way the wire would, and decode it back: the record holds
 * what the consumer receives. Returns the decoded body and its encoded size.
 */
const wireFormOf = (body: unknown, contentType: QueueContentType): { body: unknown; bytes: number } => {
    if (contentType === "v8") {
        const encoded = serialize(body);

        return { body: deserialize(encoded), bytes: encoded.byteLength };
    }

    if (contentType === "text") {
        if (typeof body !== "string") {
            throw new LunoraError("VALIDATION_ERROR", `@lunora/queue: a "text" message body must be a string, got ${typeof body}`);
        }

        return { body, bytes: encoder.encode(body).byteLength };
    }

    if (contentType === "bytes") {
        if (!(body instanceof ArrayBuffer) && !ArrayBuffer.isView(body)) {
            throw new LunoraError("VALIDATION_ERROR", '@lunora/queue: a "bytes" message body must be an ArrayBuffer or an ArrayBufferView');
        }

        return { body, bytes: body.byteLength };
    }

    // `json`, the default. `JSON.stringify` returns `undefined` for a bare
    // `undefined` / function body, which the wire cannot carry at all.
    const text: unknown = JSON.stringify(body);

    if (typeof text !== "string") {
        throw new LunoraError("VALIDATION_ERROR", `@lunora/queue: a "json" message body must be JSON-serializable, got ${typeof body}`);
    }

    return { body: JSON.parse(text) as unknown, bytes: encoder.encode(text).byteLength };
};

/** A message as the consumer decodes it, recorded under the queue or topic it went through. */
interface RecordedMessage {
    body: unknown;
    contentType?: QueueContentType;
    delaySeconds?: number;
    destination: string;
}

/**
 * A recording producer binding per name in `names`, shared by the queues and
 * topics fakes: each feeds the bindings to `@lunora/queue`'s own constructor, so
 * its validation runs before a message reaches the recorder. `read` returns the
 * record in send order, optionally only `destination`'s (an undeclared one throws,
 * naming `reader` and the declared names).
 */
const createRecorder = (
    names: ReadonlyArray<string>,
): {
    bindings: Record<string, QueueBindingLike>;
    clear: () => void;
    read: (destination: string | undefined, reader: string, noun: string) => RecordedMessage[];
} => {
    const declared = new Set(names);
    const messages: RecordedMessage[] = [];

    const encode = (destination: string, body: unknown, options: QueueSendOptions | undefined): { bytes: number; message: RecordedMessage } => {
        const contentType = options?.contentType ?? DEFAULT_CONTENT_TYPE;
        const wire = wireFormOf(body, contentType);

        if (wire.bytes > MAX_MESSAGE_BYTES) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `@lunora/queue: ${destination} message is ${String(wire.bytes)} bytes, over the Cloudflare Queues limit of ${String(MAX_MESSAGE_BYTES)} (128 KB)`,
            );
        }

        return {
            bytes: wire.bytes,
            message: {
                body: wire.body,
                contentType,
                ...(options?.delaySeconds === undefined ? {} : { delaySeconds: options.delaySeconds }),
                destination,
            },
        };
    };

    const bindingFor = (destination: string): QueueBindingLike => {
        return {
            send: (body: unknown, options?: QueueSendOptions): Promise<void> => {
                messages.push(encode(destination, body, options).message);

                return Promise.resolve();
            },
            sendBatch: (batch: Iterable<MessageSendRequestLike>, options?: QueueSendBatchOptions): Promise<void> => {
                // A message's own delay wins over the batch's, as on Cloudflare. Encode the
                // whole batch before recording any of it, so one bad body records none.
                const encoded = [...batch].map((message) =>
                    encode(destination, message.body, { contentType: message.contentType, delaySeconds: message.delaySeconds ?? options?.delaySeconds }),
                );
                const total = encoded.reduce((sum, entry) => sum + entry.bytes, 0);

                if (total > MAX_BATCH_BYTES) {
                    throw new LunoraError(
                        "VALIDATION_ERROR",
                        `@lunora/queue: ${destination} batch is ${String(total)} bytes, over the Cloudflare Queues limit of ${String(MAX_BATCH_BYTES)} (256 KB)`,
                    );
                }

                messages.push(...encoded.map((entry) => entry.message));

                return Promise.resolve();
            },
        };
    };

    return {
        bindings: Object.fromEntries([...declared].map((name) => [name, bindingFor(name)])),
        clear: () => {
            messages.length = 0;
        },
        read: (destination, reader, noun) => {
            if (destination === undefined) {
                return [...messages];
            }

            if (!declared.has(destination)) {
                throw new LunoraError("INTERNAL", `${reader}("${destination}"): no such ${noun} — declared: ${[...declared].join(", ") || "(none)"}`);
            }

            return messages.filter((message) => message.destination === destination);
        },
    };
};

const createRecordingQueues = (names: ReadonlyArray<string>): FakeQueues => {
    const recorder = createRecorder(names);

    return {
        controls: {
            clear: recorder.clear,
            sent: (queue) =>
                recorder.read(queue, "harness.queues.sent", "queue").map(({ destination, ...message }) => {
                    return { ...message, queue: destination };
                }),
        },
        surfacesFor: (scheduler) => {
            return {
                queues: createQueueContext(
                    withDeferredQueueSends(recorder.bindings, scheduler),
                    names.map((name) => {
                        return { binding: name, exportName: name, name };
                    }),
                ),
            };
        },
    };
};

/**
 * The recording `ctx.queues` for `names`; without the option, a stub that throws
 * naming it — and a `sent()` that throws too, so a handler swallowing the stub's
 * error cannot make "nothing was enqueued" pass vacuously.
 */
const createFakeQueues = (names: ReadonlyArray<string> | undefined): FakeQueues => {
    if (names !== undefined) {
        return createRecordingQueues(names);
    }

    return {
        controls: { clear: () => unavailable("queues", OPTION), sent: () => unavailable("queues", OPTION) },
        surfacesFor: () => {
            return { queues: stubProxy("queues", OPTION) as Queues };
        },
    };
};

export type { FakeQueueControls, QueueSurface, SentQueueMessage };
export { createFakeQueues, createRecorder };
