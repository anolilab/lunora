import { describe, expect, it, vi } from "vitest";

import type { MailboxSink } from "../src/capture-transport";
import { createCaptureTransport } from "../src/capture-transport";
import createMailer from "../src/create-mailer";
import { isRetryableMailError } from "../src/send-error";
import type { MailTransport, QueueLike, SendPayload } from "../src/types";

const FROM_PATTERN = /from/;
const API_KEY_PATTERN = /apiKey/;
const QUEUE_PATTERN = /queue/;
const NO_TRANSPORT_PATTERN = /no transport configured/;
const RECIPIENT_PATTERN = /at least one recipient/;

const fakeTransport = (id: string = "msg-1"): { sent: SendPayload[]; transport: MailTransport } => {
    const sent: SendPayload[] = [];
    const transport: MailTransport = {
        send: vi.fn<MailTransport["send"]>(async (payload: SendPayload) => {
            sent.push(payload);

            return { id };
        }),
    };

    return { sent, transport };
};

describe("createMailer", () => {
    it("throws when `from` is missing", () => {
        expect.assertions(1);

        expect(() => createMailer({ from: "" })).toThrow(FROM_PATTERN);
    });

    it("throws when neither apiKey nor transport is configured", () => {
        expect.assertions(1);

        expect(() => createMailer({ from: "noreply@x.test" })).toThrow(API_KEY_PATTERN);
    });

    it("builds a producer-only mailer from a queue alone: queue() works, send() rejects", async () => {
        expect.assertions(3);

        const enqueue = vi.fn<QueueLike["send"]>(async () => undefined);
        const mailer = createMailer({ from: "noreply@x.test", queue: { send: enqueue } });

        await expect(mailer.queue({ subject: "Hi", text: "x", to: "a@x.test" })).resolves.toStrictEqual({ queued: true });
        expect(enqueue).toHaveBeenCalledTimes(1);
        await expect(mailer.send({ subject: "Hi", text: "x", to: "a@x.test" })).rejects.toThrow(NO_TRANSPORT_PATTERN);
    });

    it("a queue-only mailer's send() failure is retryable, so a consumer missing its binding does not ack and drop the mail", async () => {
        expect.assertions(1);

        const mailer = createMailer({ from: "noreply@x.test", queue: { send: vi.fn<QueueLike["send"]>(async () => undefined) } });
        const failure: unknown = await mailer.send({ subject: "Hi", text: "x", to: "a@x.test" }).catch((error: unknown) => error);

        expect(isRetryableMailError(failure)).toBe(true);
    });

    it("send() forwards to the transport with the default `from`", async () => {
        expect.assertions(3);

        const { sent, transport } = fakeTransport("id-42");
        const mailer = createMailer({ from: "Default <noreply@x.test>", transport });

        const result = await mailer.send({
            subject: "Hello",
            text: "world",
            to: "alice@example.test",
        });

        expect(result).toEqual({ id: "id-42" });
        expect(sent).toHaveLength(1);
        expect(sent[0]).toMatchObject({
            from: "Default <noreply@x.test>",
            subject: "Hello",
            text: "world",
            to: "alice@example.test",
        });
    });

    it("reads a plain send's fields when called, so a reused options object is not overwritten in flight", async () => {
        expect.assertions(2);

        const { sent, transport } = fakeTransport();
        const enqueue = vi.fn<QueueLike["send"]>(async () => undefined);
        const mailer = createMailer({ from: "noreply@x.test", queue: { send: enqueue }, transport });
        const options = { subject: "Hi", text: "Hi", to: "a@x.dev" };
        const pending = [mailer.send(options), mailer.queue(options)];

        options.to = "b@x.dev";
        await Promise.all(pending);

        expect(sent.map(({ to }) => to)).toStrictEqual(["a@x.dev"]);
        expect(enqueue.mock.calls.map(([body]) => (body as SendPayload).to)).toStrictEqual(["a@x.dev"]);
    });

    it("copies a template send's recipient lists and headers when called, so refilling them for the next message changes nothing", async () => {
        expect.assertions(2);

        const { sent, transport } = fakeTransport();
        const enqueue = vi.fn<QueueLike["send"]>(async () => undefined);
        const mailer = createMailer({ from: "noreply@x.test", queue: { send: enqueue }, transport });
        let finish: () => void = () => undefined;
        const rendered = new Promise<void>((resolve) => {
            finish = resolve;
        });
        const template = {
            render: async () => {
                await rendered;

                return { html: undefined, locale: "en", subject: "Hi", text: "Hi" };
            },
        };
        const options = { bcc: ["c@x.dev"], cc: ["b@x.dev"], headers: { "X-Id": "1" }, template, to: ["a@x.dev"] };
        const pending = [mailer.send(options), mailer.queue(options)];

        options.to.splice(0, 1, "z@x.dev");
        options.cc.splice(0, 1, "y@x.dev");
        options.bcc.splice(0, 1, "w@x.dev");
        options.headers["X-Id"] = "2";
        finish();
        await Promise.all(pending);

        const original = { bcc: ["c@x.dev"], cc: ["b@x.dev"], headers: { "X-Id": "1" }, to: ["a@x.dev"] };

        expect(sent[0]).toMatchObject(original);
        expect(enqueue.mock.calls[0]?.[0]).toMatchObject(original);
    });

    it("send() honors a per-call `from` override", async () => {
        expect.assertions(1);

        const { sent, transport } = fakeTransport();
        const mailer = createMailer({ from: "Default <noreply@x.test>", transport });

        await mailer.send({ from: "Bob <bob@x.test>", subject: "Hi", text: "Hi", to: "bob@x.test" });

        expect(sent[0]?.from).toBe("Bob <bob@x.test>");
    });

    it("queue() enqueues a serializable payload and skips the transport", async () => {
        expect.assertions(4);

        const { sent, transport } = fakeTransport();
        const queueMessages: unknown[] = [];
        const queue: QueueLike = {
            send: vi.fn<QueueLike["send"]>(async (payload: unknown) => {
                queueMessages.push(payload);
            }),
        };
        const mailer = createMailer({ from: "Default <noreply@x.test>", queue, transport });

        const result = await mailer.queue({
            html: "<p>hi</p>",
            subject: "Queued",
            to: ["a@x.test", "b@x.test"],
        });

        expect(result).toEqual({ queued: true });
        expect(queueMessages).toHaveLength(1);
        expect(queueMessages[0]).toMatchObject({
            from: "Default <noreply@x.test>",
            html: "<p>hi</p>",
            subject: "Queued",
            to: ["a@x.test", "b@x.test"],
        });
        expect(sent).toHaveLength(0);
    });

    it("queue() rejects a message with no recipients instead of enqueueing a poison message", async () => {
        expect.assertions(3);

        const { sent, transport } = fakeTransport();
        const queueMessages: unknown[] = [];
        const queue: QueueLike = {
            send: vi.fn<QueueLike["send"]>(async (payload: unknown) => {
                queueMessages.push(payload);
            }),
        };
        const mailer = createMailer({ from: "Default <noreply@x.test>", queue, transport });

        // `queue()` must apply the same recipient check `send()` does, and apply it
        // BEFORE the enqueue — an empty `to` fails on every consumer attempt and
        // retries its way to the dead-letter queue after the caller was told it was queued.
        await expect(mailer.queue({ subject: "Queued", text: "hi", to: [] })).rejects.toThrow(RECIPIENT_PATTERN);
        expect(queueMessages).toHaveLength(0);
        expect(sent).toHaveLength(0);
    });

    it("send() rejects a message with no recipients on every transport", async () => {
        expect.assertions(2);

        const { sent, transport } = fakeTransport();
        const mailer = createMailer({ from: "Default <noreply@x.test>", transport });

        await expect(mailer.send({ subject: "Hi", text: "hi", to: [] })).rejects.toThrow(RECIPIENT_PATTERN);
        expect(sent).toHaveLength(0);
    });

    it("queue() requires a queue binding", async () => {
        expect.assertions(1);

        const { transport } = fakeTransport();
        const mailer = createMailer({ from: "x@x.test", transport });

        await expect(mailer.queue({ subject: "x", text: "y", to: "a@x.test" })).rejects.toThrow(QUEUE_PATTERN);
    });

    it("queue() records into the capture sink when no queue binding is configured", async () => {
        expect.assertions(3);

        const recorded: SendPayload[] = [];
        const sink: MailboxSink = {
            record: vi.fn<MailboxSink["record"]>(async (mail: SendPayload) => {
                recorded.push(mail);

                return { id: "captured-1" };
            }),
        };
        const mailer = createMailer({ from: "Default <noreply@x.test>", transport: createCaptureTransport(sink) });

        const result = await mailer.queue({ html: "<p>hi</p>", subject: "Queued", to: "a@x.test" });

        expect(result).toEqual({ queued: true });
        expect(recorded).toHaveLength(1);
        expect(recorded[0]).toMatchObject({
            from: "Default <noreply@x.test>",
            html: "<p>hi</p>",
            subject: "Queued",
            to: "a@x.test",
        });
    });

    it("queue() still enqueues (not captures) when a real queue binding is provided with a capture transport", async () => {
        expect.assertions(3);

        const recorded: SendPayload[] = [];
        const sink: MailboxSink = {
            record: vi.fn<MailboxSink["record"]>(async (mail: SendPayload) => {
                recorded.push(mail);

                return { id: "captured-1" };
            }),
        };
        const queueMessages: unknown[] = [];
        const queue: QueueLike = {
            send: vi.fn<QueueLike["send"]>(async (payload: unknown) => {
                queueMessages.push(payload);
            }),
        };
        const mailer = createMailer({ from: "Default <noreply@x.test>", queue, transport: createCaptureTransport(sink) });

        const result = await mailer.queue({ subject: "Queued", text: "hi", to: "a@x.test" });

        expect(result).toEqual({ queued: true });
        expect(queueMessages).toHaveLength(1);
        expect(recorded).toHaveLength(0);
    });
});
