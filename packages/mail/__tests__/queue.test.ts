import { createElement } from "react";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import createMailer from "../src/create-mailer";
import type { SentMailStore } from "../src/queue";
import { consumeQueuedSend } from "../src/queue";
import { isOutcomeUnknownMailError, isRetryableMailError, MailSendError } from "../src/send-error";
import type { Mailer, MailTransport, SendOptions, SendPayload } from "../src/types";

const captureTransport = (): { sent: SendPayload[]; transport: MailTransport } => {
    const sent: SendPayload[] = [];

    return {
        sent,
        transport: {
            send: async (payload) => {
                sent.push(payload);

                return { id: "ok" };
            },
        },
    };
};

const captureQueue = (): { messages: { [key: string]: unknown; idempotencyKey?: string }[]; queue: { send: (payload: unknown) => Promise<void> } } => {
    const messages: { [key: string]: unknown; idempotencyKey?: string }[] = [];

    return {
        messages,
        queue: {
            send: async (payload: unknown): Promise<void> => {
                messages.push(payload as { idempotencyKey?: string });
            },
        },
    };
};

const noopMailer = (): Mailer => {
    return {
        queue: async () => {
            return { queued: true };
        },
        send: vi.fn<Mailer["send"]>(async () => {
            return { id: "queued-send" };
        }),
    };
};

describe("queued send content", () => {
    it("refuses a react element whose explicit empty html and text win over its render, at enqueue", async () => {
        expect.assertions(2);

        const { messages, queue } = captureQueue();
        const { transport } = captureTransport();
        const mailer = createMailer({ from: "noreply@x.test", queue, transport });
        // `html: ""` is kept over the render (`??`), so nothing would be sent: react alone is no content.
        const error = await mailer
            .queue({ html: "", react: createElement("p", null, "Hi"), subject: "Hi", text: "", to: "a@x.test" })
            .catch((error_: unknown) => error_);

        expect(String(error)).toMatch(/needs `text` or `html`/u);
        expect(messages).toStrictEqual([]);
    });

    it("queues a react element's render when no html or text is given", async () => {
        expect.assertions(1);

        const { messages, queue } = captureQueue();
        const { transport } = captureTransport();
        const mailer = createMailer({ from: "noreply@x.test", queue, transport });

        await mailer.queue({ react: createElement("p", null, "Hi"), subject: "Hi", to: "a@x.test" });

        expect(messages[0]?.html).toContain("Hi");
    });

    it.each([
        ["a number as html", { html: 42 }, /`html` must be a string, got number/u],
        ["an object as text", { text: { body: "Hi" } }, /`text` must be a string, got object/u],
        ["a non-string html beside a valid text", { html: true, text: "Hi" }, /`html` must be a string, got boolean/u],
    ])("refuses %s at enqueue, as final", async (_label, content, message) => {
        expect.assertions(3);

        const { messages, queue } = captureQueue();
        const { transport } = captureTransport();
        const mailer = createMailer({ from: "noreply@x.test", queue, transport });
        // Untrusted JSON as often as typed code: truthy, but not content a provider can send.
        const error = await mailer.queue({ subject: "Hi", to: "a@x.test", ...(content as object) }).catch((error_: unknown) => error_);

        expect(isRetryableMailError(error)).toBe(false);
        expect(String(error)).toMatch(message);
        expect(messages).toStrictEqual([]);
    });

    it("refuses a message with neither text nor html at enqueue, as final", async () => {
        expect.assertions(3);

        const { messages, queue } = captureQueue();
        const { transport } = captureTransport();
        const mailer = createMailer({ from: "noreply@x.test", queue, transport });
        const error = await mailer.queue({ subject: "Hi", text: "", to: "a@x.test" }).catch((error_: unknown) => error_);

        // Queued, it would reach a provider that refuses it with no status, and be retried into the dead-letter queue.
        expect(isRetryableMailError(error)).toBe(false);
        expect(String(error)).toMatch(/needs `text` or `html`/u);
        expect(messages).toStrictEqual([]);
    });
});

describe("queued send idempotency key", () => {
    it("stays stable across two consumes of the same enqueued payload — key is minted at enqueue time, not on every redelivery", async () => {
        expect.assertions(3);

        const { messages, queue } = captureQueue();
        const { transport } = captureTransport();
        const mailer = createMailer({ from: "noreply@x.test", queue, transport });

        await mailer.queue({ subject: "Hi", text: "Hi", to: "a@x.test" });

        expect(messages).toHaveLength(1);

        const enqueued = messages[0]!;

        expect(typeof enqueued.idempotencyKey).toBe("string");

        // Simulate Cloudflare Queues redelivering the SAME message body twice —
        // `consumeQueuedSend` must forward the same key both times, proving the
        // key was minted once at enqueue and not regenerated per consume.
        const consumer = noopMailer();

        await consumeQueuedSend(consumer, enqueued);
        await consumeQueuedSend(consumer, enqueued);

        const sendMock = consumer.send as ReturnType<typeof vi.fn>;
        const firstKey = (sendMock.mock.calls[0]?.[0] as { idempotencyKey?: string }).idempotencyKey;
        const secondKey = (sendMock.mock.calls[1]?.[0] as { idempotencyKey?: string }).idempotencyKey;

        expect(firstKey).toBe(secondKey);
    });

    it("lets a caller-supplied key win over the generated one", async () => {
        expect.assertions(1);

        const { messages, queue } = captureQueue();
        const { transport } = captureTransport();
        const mailer = createMailer({ from: "noreply@x.test", queue, transport });

        await mailer.queue({ idempotencyKey: "order-42", subject: "Hi", text: "Hi", to: "a@x.test" });

        expect(messages[0]?.idempotencyKey).toBe("order-42");
    });

    it("refuses a numeric key before enqueueing it, so the consumer never acks it unsent", async () => {
        expect.assertions(3);

        const { messages, queue } = captureQueue();
        const { transport } = captureTransport();
        const mailer = createMailer({ from: "noreply@x.test", queue, transport });

        // A number matches the key pattern through its string form, but the consumer refuses it.
        const error = await mailer
            .queue({ idempotencyKey: 42 as unknown as string, subject: "Hi", text: "Hi", to: "a@x.test" })
            .catch((error_: unknown) => error_);

        expect(error).toBeInstanceOf(MailSendError);
        expect(isRetryableMailError(error)).toBe(false);
        expect(messages).toHaveLength(0);
    });

    it.each([".", ".."])("refuses the key %j before enqueueing it, as Workers KV rejects it as a key name", async (idempotencyKey) => {
        expect.assertions(2);

        const { messages, queue } = captureQueue();
        const { transport } = captureTransport();
        const mailer = createMailer({ from: "noreply@x.test", queue, transport });

        await expect(mailer.queue({ idempotencyKey, subject: "Hi", text: "Hi", to: "a@x.test" })).rejects.toThrow(/idempotencyKey/u);
        expect(messages).toHaveLength(0);
    });

    it("refuses a non-list `bcc`, wraps a lone address into a list and keeps a list as is", async () => {
        expect.assertions(4);

        const mailer = noopMailer();
        const refusal = await consumeQueuedSend(mailer, { bcc: 42, subject: "Hi", text: "Hi", to: "a@x.test" }).catch((error: unknown) => error);

        expect(refusal).toBeInstanceOf(MailSendError);
        expect(isRetryableMailError(refusal)).toBe(false);

        await consumeQueuedSend(mailer, { bcc: "b@x.test", subject: "Hi", text: "Hi", to: "a@x.test" });

        await consumeQueuedSend(mailer, { bcc: ["b@x.test", "c@x.test"], subject: "Hi", text: "Hi", to: "a@x.test" });

        expect(vi.mocked(mailer.send).mock.calls[0]?.[0].bcc).toStrictEqual(["b@x.test"]);
        expect(vi.mocked(mailer.send).mock.calls[1]?.[0].bcc).toStrictEqual(["b@x.test", "c@x.test"]);
    });

    it("still rejects malformed queue bodies (regression guard)", async () => {
        expect.assertions(2);

        await expect(consumeQueuedSend(noopMailer(), { to: "a@x.test" })).rejects.toThrow(/string `subject`/);
        await expect(consumeQueuedSend(noopMailer(), { idempotencyKey: 42, subject: "Hi", text: "Hi", to: "a@x.test" })).rejects.toThrow(
            /`idempotencyKey` must be a string/,
        );
    });
});

describe("consumeQueuedSend with a sent-mail store", () => {
    const body = { idempotencyKey: "order-42", subject: "Hi", text: "Hi", to: "a@x.test" };

    /** A KV-shaped store over a Map, recording every `put`. */
    /** The sent records a store was given, without the attempt marks kept beside them. */
    const recordsOf = (puts: { key: string; ttl: number; value: string }[]) =>
        puts.filter((put) => !put.key.startsWith("sending ") && !put.key.startsWith("failed "));

    const memoryStore = (initial: Record<string, string> = {}) => {
        const entries = new Map(Object.entries(initial));
        const puts: { key: string; ttl: number; value: string }[] = [];

        return {
            entries,
            puts,
            store: {
                get: async (key: string) => entries.get(key) ?? null,
                put: async (key: string, value: string, options: { expirationTtl: number }) => {
                    puts.push({ key, ttl: options.expirationTtl, value });
                    entries.set(key, value);
                },
            } satisfies SentMailStore,
        };
    };

    it("sends once, records the key with the provider id, and acks a redelivery without a second send", async () => {
        expect.assertions(4);

        const mailer = noopMailer();
        const { puts, store } = memoryStore();

        const first = await consumeQueuedSend(mailer, body, { sent: store });
        const redelivered = await consumeQueuedSend(mailer, body, { sent: store });

        expect(first).toStrictEqual({ deduplicated: false, id: "queued-send" });
        expect(redelivered).toStrictEqual({ deduplicated: true, id: "queued-send" });
        expect(mailer.send).toHaveBeenCalledTimes(1);
        expect(puts).toStrictEqual([
            { key: "sending 1 order-42", ttl: 15 * 86_400, value: "sending" },
            { key: "order-42", ttl: 86_400, value: "queued-send" },
        ]);
    });

    it("keeps the attempt mark as long as a queued message can live, even with a shorter TTL", async () => {
        expect.assertions(1);

        const { puts, store } = memoryStore();

        await consumeQueuedSend(noopMailer(), body, { sent: store, sentTtlSeconds: 60 });

        expect(puts.find((put) => put.key === "sending 1 order-42")?.ttl).toBe(15 * 86_400);
    });

    it("never takes a message keyed like a mark for one already sent", async () => {
        expect.assertions(2);

        const mailer = noopMailer();
        const { store } = memoryStore();

        await consumeQueuedSend(mailer, { ...body, idempotencyKey: "foo" }, { sent: store });

        await expect(consumeQueuedSend(mailer, { ...body, idempotencyKey: "foo#attempt" }, { sent: store })).resolves.toMatchObject({ deduplicated: false });
        expect(mailer.send).toHaveBeenCalledTimes(2);
    });

    it("remembers a key for the configured TTL", async () => {
        expect.assertions(1);

        const { puts, store } = memoryStore();

        await consumeQueuedSend(noopMailer(), body, { sent: store, sentTtlSeconds: 3600 });

        expect(recordsOf(puts)[0]?.ttl).toBe(3600);
    });

    it.each([30, 0, -1, 90.5, Number.NaN, Number.POSITIVE_INFINITY])(
        "fails a sentTtlSeconds of %s as retryable before touching the store, since every record would fail",
        async (sentTtlSeconds) => {
            expect.assertions(4);

            const mailer = noopMailer();
            const { store } = memoryStore();
            const get = vi.spyOn(store, "get");

            const error = await consumeQueuedSend(mailer, body, { sent: store, sentTtlSeconds }).catch((error_: unknown) => error_);

            expect(error).toBeInstanceOf(MailSendError);
            expect(isRetryableMailError(error)).toBe(true);
            expect(get).not.toHaveBeenCalled();
            expect(mailer.send).not.toHaveBeenCalled();
        },
    );

    it("warns when the store was passed but is undefined, as an unbound KV namespace is", async () => {
        expect.assertions(2);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        await consumeQueuedSend(noopMailer(), body, { sent: undefined });
        await consumeQueuedSend(noopMailer(), body);

        expect(warn).toHaveBeenCalledTimes(1);
        expect(JSON.parse(String(warn.mock.calls[0]?.[0]))).toMatchObject({
            event: "lunora.mail.sent_store_unbound",
            message: expect.stringContaining("not deduplicated"),
        });

        warn.mockRestore();
    });

    it("does not record a failed send, so the redelivery sends", async () => {
        expect.assertions(3);

        const { puts, store } = memoryStore();
        const send = vi
            .fn<Mailer["send"]>()
            .mockRejectedValueOnce(new MailSendError({ retryable: true }))
            .mockResolvedValueOnce({ id: "second-try" });
        const mailer: Mailer = {
            queue: async () => {
                return { queued: true };
            },
            send,
        };

        await expect(consumeQueuedSend(mailer, body, { sent: store })).rejects.toBeInstanceOf(MailSendError);
        await expect(consumeQueuedSend(mailer, body, { sent: store })).resolves.toStrictEqual({ deduplicated: false, id: "second-try" });
        expect(recordsOf(puts)).toHaveLength(1);
    });

    it("does not record a retryable timed-out send, so the redelivery re-sends under the same key and is then recorded", async () => {
        expect.assertions(5);

        const { puts, store } = memoryStore();
        const send = vi
            .fn<Mailer["send"]>()
            .mockRejectedValueOnce(new MailSendError({ outcomeUnknown: true, retryable: true }))
            .mockResolvedValueOnce({ id: "provider-original" });
        const mailer: Mailer = {
            queue: async () => {
                return { queued: true };
            },
            send,
        };

        const timedOut = await consumeQueuedSend(mailer, body, { sent: store }).catch((error: unknown) => error);

        expect(isRetryableMailError(timedOut)).toBe(true);
        expect(recordsOf(puts)).toHaveLength(0);

        await expect(consumeQueuedSend(mailer, body, { sent: store })).resolves.toStrictEqual({ deduplicated: false, id: "provider-original" });
        expect(send.mock.calls.map(([options]) => options.idempotencyKey)).toStrictEqual(["order-42", "order-42"]);
        await expect(consumeQueuedSend(mailer, body, { sent: store })).resolves.toStrictEqual({ deduplicated: true, id: "provider-original" });
    });

    it("fails as retryable without sending when the store cannot be read: nothing has gone out yet", async () => {
        expect.assertions(2);

        const mailer = noopMailer();
        const store: SentMailStore = {
            get: async () => {
                throw new Error("KV unavailable");
            },
            put: async () => undefined,
        };

        const error = await consumeQueuedSend(mailer, body, { sent: store }).catch((error_: unknown) => error_);

        expect(isRetryableMailError(error)).toBe(true);
        expect(mailer.send).not.toHaveBeenCalled();
    });

    it("returns the id when the store cannot be written after the send, rather than redelivering a sent message", async () => {
        expect.assertions(2);

        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const store: SentMailStore = {
            get: async () => null,
            put: async (key) => {
                if (!key.startsWith("sending ")) {
                    throw new Error("KV write failed");
                }
            },
        };

        const result = await consumeQueuedSend(noopMailer(), body, { sent: store });

        expect(result).toStrictEqual({ deduplicated: false, id: "queued-send" });
        expect(JSON.parse(String(consoleError.mock.calls[0]?.[0]))).toMatchObject({
            error: { message: expect.any(String) },
            event: "lunora.mail.sent_record_failed",
            message: expect.stringContaining("could not record the idempotency key"),
        });

        consoleError.mockRestore();
    });

    it("sends when the store answers a missing key with undefined, as Durable Object storage does", async () => {
        expect.assertions(2);

        const mailer = noopMailer();
        const store: SentMailStore = {
            get: async () => undefined,
            put: async () => undefined,
        };

        await expect(consumeQueuedSend(mailer, body, { sent: store })).resolves.toStrictEqual({ deduplicated: false, id: "queued-send" });
        expect(mailer.send).toHaveBeenCalledTimes(1);
    });

    describe("recording a sent key", () => {
        afterEach(() => {
            vi.useRealTimers();
        });

        it("gives up on a store write that never answers, logs it and still returns the id", async () => {
            expect.assertions(3);

            vi.useFakeTimers();

            const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
            const store: SentMailStore = {
                get: async () => null,
                put: async (key) =>
                    key.startsWith("sending ")
                        ? undefined
                        : new Promise<void>(() => {
                              // never settles, as a stalled store looks
                          }),
            };
            let result: unknown = "pending";

            const settled = consumeQueuedSend(noopMailer(), body, { sent: store }).then((value) => {
                result = value;

                return value;
            });

            await vi.advanceTimersByTimeAsync(10_000);

            // Checked before awaiting, so an unbounded write fails here instead of hanging the test.
            expect(result).toStrictEqual({ deduplicated: false, id: "queued-send" });
            expect(JSON.parse(String(consoleError.mock.calls[0]?.[0]))).toMatchObject({
                error: { message: expect.any(String) },
                event: "lunora.mail.sent_record_failed",
                message: expect.stringContaining("could not record the idempotency key"),
            });
            expect(vi.getTimerCount()).toBe(0);

            await settled;
            consoleError.mockRestore();
        });

        it("fails a read that never settles as retryable, before anything is sent", async () => {
            expect.assertions(3);

            vi.useFakeTimers();

            const mailer = noopMailer();
            const store: SentMailStore = {
                get: async () =>
                    await new Promise<null>(() => {
                        // never settles, as a stalled store looks
                    }),
                put: async () => undefined,
            };

            const settled = consumeQueuedSend(mailer, body, { sent: store }).catch((error: unknown) => error);

            await vi.advanceTimersByTimeAsync(10_000);

            const error = await settled;

            expect(isRetryableMailError(error)).toBe(true);
            expect(mailer.send).not.toHaveBeenCalled();
            expect(vi.getTimerCount()).toBe(0);
        });

        it("leaves no timer behind once the store write answers", async () => {
            expect.assertions(2);

            vi.useFakeTimers();

            const { puts, store } = memoryStore();

            await consumeQueuedSend(noopMailer(), body, { sent: store });

            expect(recordsOf(puts)).toHaveLength(1);
            expect(vi.getTimerCount()).toBe(0);
        });
    });

    describe("a send that may have landed, against the provider's 24-hour dedupe window", () => {
        const HOUR_MS = 60 * 60 * 1000;

        const failingMailer = (error: MailSendError): Mailer => {
            return {
                queue: async () => {
                    return { queued: true };
                },
                send: vi.fn<Mailer["send"]>(async () => {
                    throw error;
                }),
            };
        };

        const deduped = (): MailSendError => new MailSendError({ outcomeUnknown: true, retryable: true });

        it.each([
            ["with a store", true],
            ["without a store", false],
        ])("is not retried %s once the message is 23 hours old: the provider may no longer drop the repeat", async (_label, withStore) => {
            expect.assertions(2);

            const { store } = memoryStore();
            const enqueuedAt = new Date(Date.now() - 23 * HOUR_MS);

            const error = await consumeQueuedSend(failingMailer(deduped()), body, { enqueuedAt, ...(withStore ? { sent: store } : {}) }).catch(
                (error_: unknown) => error_,
            );

            expect(isOutcomeUnknownMailError(error)).toBe(true);
            expect(isRetryableMailError(error)).toBe(false);
        });

        it("is not retried when the enqueue time is not a valid date", async () => {
            expect.assertions(1);

            const error = await consumeQueuedSend(failingMailer(deduped()), body, { enqueuedAt: new Date(Number.NaN) }).catch((error_: unknown) => error_);

            expect(isRetryableMailError(error)).toBe(false);
        });

        it("is still retried inside the window, and without an enqueue time", async () => {
            expect.assertions(2);

            const original = deduped();
            const recent = new Date(Date.now() - 22 * HOUR_MS);

            await expect(consumeQueuedSend(failingMailer(original), body, { enqueuedAt: recent })).rejects.toBe(original);
            await expect(consumeQueuedSend(failingMailer(original), body)).rejects.toBe(original);
        });

        it("refuses a redelivery past the window before asking the provider: an earlier attempt may have landed", async () => {
            expect.assertions(3);

            const mailer = noopMailer();
            const enqueuedAt = new Date(Date.now() - 23 * HOUR_MS);

            const error = await consumeQueuedSend(mailer, body, { attempts: 2, enqueuedAt }).catch((error_: unknown) => error_);

            expect(isOutcomeUnknownMailError(error)).toBe(true);
            expect(isRetryableMailError(error)).toBe(false);
            expect(mailer.send).not.toHaveBeenCalled();
        });

        it("sends a first delivery at any age, and a redelivery inside the window", async () => {
            expect.assertions(2);

            await expect(consumeQueuedSend(noopMailer(), body, { attempts: 1, enqueuedAt: new Date(0) })).resolves.toMatchObject({ id: "queued-send" });
            await expect(consumeQueuedSend(noopMailer(), body, { attempts: 3, enqueuedAt: new Date(Date.now() - 22 * HOUR_MS) })).resolves.toMatchObject({
                id: "queued-send",
            });
        });

        it("sends an old message whose first delivery failed on the store read, before anything went out", async () => {
            expect.assertions(3);

            const { entries, store } = memoryStore();
            const enqueuedAt = new Date(Date.now() - 23 * HOUR_MS);
            const mailer = noopMailer();
            const down: SentMailStore = {
                get: async () => {
                    throw new Error("KV unavailable");
                },
                put: async () => undefined,
            };

            const first = await consumeQueuedSend(mailer, body, { attempts: 1, enqueuedAt, sent: down }).catch((error: unknown) => error);

            expect(isRetryableMailError(first)).toBe(true);
            await expect(consumeQueuedSend(mailer, body, { attempts: 2, enqueuedAt, sent: store })).resolves.toStrictEqual({
                deduplicated: false,
                id: "queued-send",
            });
            expect(entries.get("order-42")).toBe("queued-send");
        });

        it("refuses an old redelivery whose earlier delivery reached the provider and left no record", async () => {
            expect.assertions(3);

            const { store } = memoryStore({ "sending 1 order-42": "sending" });
            const mailer = noopMailer();

            const error = await consumeQueuedSend(mailer, body, { attempts: 2, enqueuedAt: new Date(Date.now() - 23 * HOUR_MS), sent: store }).catch(
                (error_: unknown) => error_,
            );

            expect(isOutcomeUnknownMailError(error)).toBe(true);
            expect(isRetryableMailError(error)).toBe(false);
            expect(mailer.send).not.toHaveBeenCalled();
        });

        it("sends an old redelivery whose earlier send is known not to have gone out", async () => {
            expect.assertions(3);

            const { entries, store } = memoryStore();
            const enqueuedAt = new Date(Date.now() - 23 * HOUR_MS);

            await expect(consumeQueuedSend(failingMailer(new MailSendError({ retryable: true })), body, { enqueuedAt, sent: store })).rejects.toBeInstanceOf(
                MailSendError,
            );
            expect(entries.get("failed 1 order-42")).toBe("failed");
            await expect(consumeQueuedSend(noopMailer(), body, { attempts: 2, enqueuedAt, sent: store })).resolves.toMatchObject({ id: "queued-send" });
        });

        it("keeps an earlier attempt that may have landed even when a later one fails knowingly", async () => {
            expect.assertions(2);

            const { store } = memoryStore();
            const enqueuedAt = new Date(Date.now() - 22 * HOUR_MS);
            const send = vi
                .fn<Mailer["send"]>()
                .mockRejectedValueOnce(new MailSendError({ outcomeUnknown: true, retryable: true }))
                .mockRejectedValueOnce(new MailSendError({ retryable: true }))
                .mockResolvedValueOnce({ id: "repeat" });
            const mailer: Mailer = {
                queue: async () => {
                    return { queued: true };
                },
                send,
            };

            await consumeQueuedSend(mailer, body, { attempts: 1, enqueuedAt, sent: store }).catch(() => undefined);
            await consumeQueuedSend(mailer, body, { attempts: 2, enqueuedAt, sent: store }).catch(() => undefined);

            const late = await consumeQueuedSend(mailer, body, { attempts: 3, enqueuedAt: new Date(Date.now() - 23 * HOUR_MS), sent: store }).catch(
                (error: unknown) => error,
            );

            expect(isOutcomeUnknownMailError(late)).toBe(true);
            expect(send).toHaveBeenCalledTimes(2);
        });

        it("writes no key twice, so Workers KV's one-write-per-second limit never drops a mark", async () => {
            expect.assertions(2);

            const written = new Set<string>();
            const { entries, store: memory } = memoryStore();
            const store: SentMailStore = {
                get: memory.get,
                put: async (key, value, options) => {
                    if (written.has(key)) {
                        throw new Error("KV: too many writes to the same key");
                    }

                    written.add(key);
                    await memory.put(key, value, options);
                },
            };
            const enqueuedAt = new Date(Date.now() - 23 * HOUR_MS);

            await consumeQueuedSend(failingMailer(new MailSendError({ retryable: true })), body, { attempts: 1, enqueuedAt, sent: store }).catch(
                () => undefined,
            );

            expect(entries.get("failed 1 order-42")).toBe("failed");
            await expect(consumeQueuedSend(noopMailer(), body, { attempts: 2, enqueuedAt, sent: store })).resolves.toMatchObject({ id: "queued-send" });
        });

        it("sends nothing when the send cannot be marked first, and fails as retryable", async () => {
            expect.assertions(2);

            const mailer = noopMailer();
            const store: SentMailStore = {
                get: async () => null,
                put: async () => {
                    throw new Error("KV write failed");
                },
            };

            const error = await consumeQueuedSend(mailer, body, { sent: store }).catch((error_: unknown) => error_);

            expect(isRetryableMailError(error)).toBe(true);
            expect(mailer.send).not.toHaveBeenCalled();
        });

        it("leaves an ordinary retryable failure retryable however old the message is", async () => {
            expect.assertions(1);

            const original = new MailSendError({ retryable: true });

            await expect(consumeQueuedSend(failingMailer(original), body, { enqueuedAt: new Date(0) })).rejects.toBe(original);
        });
    });

    it("refuses a body without an idempotency key, which it could not dedupe", async () => {
        expect.assertions(3);

        const mailer = noopMailer();
        const { store } = memoryStore();

        const error = await consumeQueuedSend(mailer, { subject: "Hi", text: "Hi", to: "a@x.test" }, { sent: store }).catch((error_: unknown) => error_);

        expect(error).toBeInstanceOf(MailSendError);
        expect(isRetryableMailError(error)).toBe(false);
        expect(mailer.send).not.toHaveBeenCalled();
    });

    it("refuses a key the provider or store would reject before the store is read", async () => {
        expect.assertions(4);

        const mailer = noopMailer();
        // A store that fails on the over-long key, as Workers KV does past 512 bytes.
        const get = vi.fn<SentMailStore["get"]>(async () => {
            throw new Error("KV GET failed: 414 UTF-8 encoded length exceeds key length limit");
        });
        const store: SentMailStore = { get, put: async () => undefined };

        const error = await consumeQueuedSend(mailer, { idempotencyKey: "k".repeat(600), subject: "Hi", text: "Hi", to: "a@x.test" }, { sent: store }).catch(
            (error_: unknown) => error_,
        );

        expect(error).toBeInstanceOf(MailSendError);
        expect(isRetryableMailError(error)).toBe(false);
        expect(get).not.toHaveBeenCalled();
        expect(mailer.send).not.toHaveBeenCalled();
    });

    it.each([".", ".."])("refuses the key %j before the store is read, as Workers KV rejects it as a key name", async (idempotencyKey) => {
        expect.assertions(3);

        const mailer = noopMailer();
        const get = vi.fn<SentMailStore["get"]>(async () => null);

        const error = await consumeQueuedSend(
            mailer,
            { idempotencyKey, subject: "Hi", text: "Hi", to: "a@x.test" },
            { sent: { get, put: async () => undefined } },
        ).catch((error_: unknown) => error_);

        expect(isRetryableMailError(error)).toBe(false);
        expect(get).not.toHaveBeenCalled();
        expect(mailer.send).not.toHaveBeenCalled();
    });

    it("accepts a Workers KV namespace as the store", () => {
        // Checked by the type checker (lint:types), not at runtime.
        expect.assertions(0);

        expectTypeOf<KVNamespace>().toExtend<SentMailStore>();
    });
});

describe("a consumer's mailer", () => {
    it("may be one whose send takes only plain messages", async () => {
        expect.assertions(1);

        // A custom mailer typed against plain sends, as a consumer Worker or a test double is: queued
        // messages are already rendered, so it needs no template support.
        const send = vi.fn<(options: SendOptions) => Promise<{ id: string }>>(async () => {
            return { id: "plain" };
        });

        await expect(consumeQueuedSend({ send }, { idempotencyKey: "k", subject: "Hi", text: "Hi", to: "a@x.test" })).resolves.toMatchObject({ id: "plain" });
    });

    it("may be an inline adapter that also queues", async () => {
        expect.assertions(1);

        // The object literal is the point: lint:types rejects `queue` as an excess property on a send-only parameter.
        await expect(
            consumeQueuedSend(
                {
                    queue: async () => {
                        return { queued: true as const };
                    },
                    // Unannotated: lint:types fails with an implicit any if `send`'s parameter is not inferred.
                    send: async (options) => {
                        return { id: `inline:${options.subject}` };
                    },
                },
                { idempotencyKey: "k", subject: "Hi", text: "Hi", to: "a@x.test" },
            ),
        ).resolves.toMatchObject({ id: "inline:Hi" });
    });
});
