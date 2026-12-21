import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChatConfig } from "../src/chat";
import { chatBreakerKey } from "../src/chat";
import { failureReasonOf, recordFailureReason } from "../src/destination";
import type { LunoraWebhookPayload, WebhookConfig } from "../src/webhook";
import { webhookBreakerKey } from "../src/webhook";
import { FetchStub, makeNotify, slackHook } from "./helpers";

describe("chat and webhook destinations", () => {
    const stub = new FetchStub();
    const { stubFetch } = stub;

    beforeEach(() => {
        stub.reset();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe("failure reasons", () => {
        it.each([
            [404, "gone"],
            [410, "gone"],
            [400, "rejected"],
            [401, "rejected"],
            [403, "rejected"],
            [429, "unavailable"],
            [500, "unavailable"],
            [503, "unavailable"],
        ] as const)("reports HTTP %i as %s", async (status, reason) => {
            expect.hasAssertions();

            stubFetch(() => new Response("no", { status }));

            const receipt = await makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://reason.example.com/x" });

            expect(receipt).toMatchObject({ reason, successful: false });
        });

        it("reports a network failure as unavailable and leaves a success without a reason", async () => {
            expect.hasAssertions();

            const notify = makeNotify({ webhook: {} });

            stubFetch(() => {
                throw new TypeError("fetch failed: https://reason.example.com/secret");
            });

            const failed = await notify.webhook({ body: {}, url: "https://reason.example.com/secret" });

            expect(failed).toMatchObject({ reason: "unavailable", successful: false });
            expect(JSON.stringify(failed)).not.toContain("secret");

            vi.restoreAllMocks();
            stubFetch();

            const ok = await notify.webhook({ body: {}, url: "https://reason.example.com/secret" });

            expect(ok.successful).toBe(true);
            expect(ok).not.toHaveProperty("reason");
        });

        it("does not carry a failure reason over to a later successful send of the same payload object", async () => {
            expect.hasAssertions();

            const notify = makeNotify({ webhook: {} });
            const payload = { body: {}, url: "https://reuse.example.com/x" };

            stubFetch(() => new Response("", { status: 410 }));

            await expect(notify.webhook(payload)).resolves.toMatchObject({ reason: "gone", successful: false });

            vi.restoreAllMocks();
            stubFetch();

            const ok = await notify.webhook(payload);

            expect(ok.successful).toBe(true);
            expect(ok).not.toHaveProperty("reason");
        });

        it("forgets a recorded reason when the same payload fails later without one", () => {
            expect.hasAssertions();

            const payload = {};

            recordFailureReason(payload, "gone");

            expect(failureReasonOf(payload)).toBe("gone");

            recordFailureReason(payload, undefined);

            expect(failureReasonOf(payload)).toBeUndefined();
            expect(failureReasonOf("not an object")).toBeUndefined();
        });

        it("keeps each receipt's own reason when one payload object is sent twice at once", async () => {
            expect.hasAssertions();

            // The first request is refused as gone, the second as rejected; the two sends share one payload object.
            let seen = 0;

            stubFetch(() => {
                seen += 1;

                return new Response("", { status: seen === 1 ? 410 : 400 });
            });

            const notify = makeNotify({ webhook: {} });
            const payload = { body: {}, url: "https://twice.example.com/x" };

            const receipts = await Promise.all([notify.webhook(payload), notify.webhook(payload)]);

            expect(receipts.map((receipt) => receipt.reason).toSorted((a, b) => String(a).localeCompare(String(b)))).toStrictEqual(["gone", "rejected"]);
        });

        it("keeps each channel's own reason when one message object is sent twice at once", async () => {
            expect.hasAssertions();

            let seen = 0;

            stubFetch(() => {
                seen += 1;

                return new Response("", { status: seen === 1 ? 410 : 400 });
            });

            const notify = makeNotify({ webhook: {} });
            const message = { webhook: { body: {}, url: "https://twice.example.com/y" } };

            const [first, second] = await Promise.all([notify.send(message), notify.send(message)]);

            expect([first?.[0]?.reason, second?.[0]?.reason].toSorted((a, b) => String(a).localeCompare(String(b)))).toStrictEqual(["gone", "rejected"]);
        });

        it("sends a payload whose fields come from a prototype getter", async () => {
            expect.hasAssertions();

            stubFetch();

            const prototype = {
                get url(): string {
                    return "https://proto.example.com/x";
                },
            };
            const target = (): LunoraWebhookPayload => Object.create(prototype, { body: { enumerable: true, value: { a: 1 } } });

            const notify = makeNotify({ webhook: {} });

            await expect(notify.webhook(target())).resolves.toMatchObject({ successful: true });
            await expect(notify.send({ webhook: target() })).resolves.toMatchObject([{ successful: true }]);
            expect(stub.calls.map((call) => call.url)).toStrictEqual(["https://proto.example.com/x", "https://proto.example.com/x"]);
        });

        it("carries the reason on the receipts of a multi-channel send too", async () => {
            expect.hasAssertions();

            stubFetch(() => new Response("gone", { status: 410 }));

            const receipts = await makeNotify({ chat: { slack: { to: slackHook } }, webhook: {} }).send({
                chat: { text: "hi" },
                webhook: { body: {}, url: "https://multi.example.com/x" },
            });

            expect(receipts.map((receipt) => receipt.reason)).toStrictEqual(["gone", "gone"]);
        });

        it("does not retry a gone or a rejected destination, but retries an unavailable one", async () => {
            expect.hasAssertions();

            const notify = makeNotify({ webhook: {} });

            stubFetch(() => new Response("", { status: 404 }));
            await notify.webhook({ body: {}, url: "https://retry.example.com/gone" });
            stubFetch(() => new Response("", { status: 400 }));
            await notify.webhook({ body: {}, url: "https://retry.example.com/bad" });

            expect(stub.calls).toHaveLength(2);

            stub.calls = [];
            stubFetch(() => new Response("", { status: 503 }));
            await notify.webhook({ body: {}, url: "https://retry.example.com/down" });

            expect(stub.calls.length).toBeGreaterThan(1);
        });
    });

    describe("a send its caller cancels", () => {
        /** A fetch that never answers on its own: it settles only when the request's signal aborts, as a hung sink does. */
        const hangUntilAborted = (): void => {
            stubFetch(
                ({ init }) =>
                    new Promise<Response>((_resolve, reject) => {
                        init.signal?.addEventListener("abort", () => {
                            reject(new DOMException("aborted", "AbortError"));
                        });
                    }),
            );
        };

        it.each([
            [
                "a webhook",
                (notify: ReturnType<typeof makeNotify>, signal: AbortSignal) => notify.webhook({ body: {}, signal, url: "https://cancel.example.com/x" }),
            ],
            [
                "a chat message",
                (notify: ReturnType<typeof makeNotify>, signal: AbortSignal) =>
                    notify.chat({ signal, text: "hi", to: "https://hooks.slack.com/services/T/B/x" }),
            ],
        ] as const)("aborts the request of %s, and the cancelled send is not retried", async (_name, send) => {
            expect.hasAssertions();

            hangUntilAborted();

            const notify = makeNotify({ chat: { slack: {} }, webhook: {} });
            const controller = new AbortController();
            const receipt = send(notify, controller.signal);

            await vi.waitFor(() => {
                expect(stub.calls).toHaveLength(1);
            });
            controller.abort();

            await expect(receipt).resolves.toMatchObject({ reason: "rejected", successful: false });
            // A cancelled request is the caller's decision: retrying it would send the message the caller gave up on.
            expect(stub.calls).toHaveLength(1);
            expect(stub.calls[0]?.init.signal?.aborted).toBe(true);
        });

        it("sends nothing when the signal is aborted before the send starts", async () => {
            expect.hasAssertions();

            stubFetch();

            const receipt = await makeNotify({ webhook: {} }).webhook({ body: {}, signal: AbortSignal.abort(), url: "https://cancel.example.com/x" });

            expect(receipt).toMatchObject({ reason: "rejected", successful: false });
            expect(stub.calls).toHaveLength(0);
        });

        it("reports a send cancelled while the destination is being validated as cancelled, not as an outage", async () => {
            expect.hasAssertions();

            const controller = new AbortController();
            const requested: string[] = [];

            // The caller gives up while the DNS lookup is in flight, and the lookup then fails.
            vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
                requested.push(input instanceof Request ? input.url : String(input));
                controller.abort();

                throw new TypeError("dns down");
            });

            const receipt = await makeNotify({ webhook: {} }).webhook({ body: {}, signal: controller.signal, url: "https://validating.example.com/x" });

            expect(receipt).toMatchObject({ reason: "rejected", successful: false });
            // A rejected send is not retried, so the lookup ran once (an A and an AAAA query) and the destination was never called.
            expect(requested).toHaveLength(2);
            expect(requested.every((url) => url.startsWith("https://cloudflare-dns.com/dns-query"))).toBe(true);
        });

        it("reports a failure status whose body was cut short by the caller's cancel as cancelled", async () => {
            expect.hasAssertions();

            const notify = makeNotify({ webhook: {} });
            let controller = new AbortController();

            stubFetch(
                () =>
                    new Response(
                        new ReadableStream({
                            start: (stream) => {
                                controller.abort();
                                stream.error(new Error("cut"));
                            },
                        }),
                        { status: 503 },
                    ),
            );

            // More cancellations than the circuit's threshold of consecutive failures.
            for (let attempt = 0; attempt < 6; attempt += 1) {
                controller = new AbortController();

                // eslint-disable-next-line no-await-in-loop -- one cancelled send settles before the next starts
                const receipt = await notify.webhook({ body: {}, signal: controller.signal, url: "https://cut.example.com/x" });

                expect(receipt).toMatchObject({ reason: "rejected", successful: false });
            }

            vi.restoreAllMocks();
            stubFetch();

            // A circuit charged by the cancelled sends would shed this one.
            await expect(notify.webhook({ body: {}, url: "https://cut.example.com/x" })).resolves.toMatchObject({ successful: true });
        });

        it("keeps a 2xx whose body the caller's cancel cut short as delivered", async () => {
            expect.hasAssertions();

            const controller = new AbortController();

            stubFetch(
                () =>
                    new Response(
                        new ReadableStream({
                            start: (stream) => {
                                controller.abort();
                                stream.error(new Error("cut"));
                            },
                        }),
                        { status: 200 },
                    ),
            );

            const receipt = await makeNotify({ webhook: {} }).webhook({ body: {}, signal: controller.signal, url: "https://accepted.example.com/x" });

            expect(receipt).toMatchObject({ successful: true });
        });

        it("does not count a cancelled send against the destination's circuit", async () => {
            expect.hasAssertions();

            hangUntilAborted();

            const notify = makeNotify({ webhook: {} });

            // More cancellations than the circuit's threshold of consecutive failures.
            for (let attempt = 0; attempt < 6; attempt += 1) {
                const controller = new AbortController();
                const receipt = notify.webhook({ body: {}, signal: controller.signal, url: "https://cancel.example.com/x" });

                // eslint-disable-next-line no-await-in-loop -- each send must reach the stubbed fetch before it is cancelled
                await vi.waitFor(() => {
                    expect(stub.calls).toHaveLength(attempt + 1);
                });
                controller.abort();
                // eslint-disable-next-line no-await-in-loop -- one cancelled send settles before the next starts
                await receipt;
            }

            vi.restoreAllMocks();
            stubFetch();

            await expect(notify.webhook({ body: {}, url: "https://cancel.example.com/x" })).resolves.toMatchObject({ successful: true });
        });
    });

    describe("per-destination circuit breaker", () => {
        it("opens for the failing destination only", async () => {
            expect.hasAssertions();

            const notify = makeNotify({ webhook: {} });
            const down = "https://tenant-a.example.com/hook";
            const up = "https://tenant-b.example.com/hook";

            stubFetch(({ url }) => (url === down ? new Response("", { status: 503 }) : new Response("ok")));

            let shed = false;

            for (let attempt = 0; attempt < 6 && !shed; attempt += 1) {
                // eslint-disable-next-line no-await-in-loop -- each send has to see the circuit state left by the one before
                const receipt = await notify.webhook({ body: {}, url: down });

                shed = JSON.stringify(receipt).includes("circuit open");
            }

            expect(shed).toBe(true);

            const before = stub.calls.length;

            await expect(notify.webhook({ body: {}, url: down })).resolves.toMatchObject({ reason: "unavailable", successful: false });
            expect(stub.calls).toHaveLength(before);

            await expect(notify.webhook({ body: {}, url: up })).resolves.toMatchObject({ successful: true });
        });

        it("keeps a bounded number of circuits, so a destination long unused starts closed again", async () => {
            expect.hasAssertions();

            const notify = makeNotify({ webhook: {} });
            const down = "https://cap.example.com/down";

            stubFetch(({ url }) => (url === down ? new Response("", { status: 503 }) : new Response("ok")));

            let shed = false;

            for (let attempt = 0; attempt < 10 && !shed; attempt += 1) {
                // eslint-disable-next-line no-await-in-loop -- each send has to see the circuit state left by the one before
                shed = JSON.stringify(await notify.webhook({ body: {}, url: down })).includes("circuit open");
            }

            expect(shed).toBe(true);

            // More distinct destinations than one isolate keeps circuits for.
            for (let index = 0; index < 1100; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- sequential on purpose
                await notify.webhook({ body: {}, url: `https://cap.example.com/ok-${String(index)}` });
            }

            const before = stub.calls.length;

            await notify.webhook({ body: {}, url: down });

            expect(stub.calls.length).toBeGreaterThan(before);
        });

        it("does not count a gone or a rejected destination as the service being down", async () => {
            expect.hasAssertions();

            const notify = makeNotify({ webhook: {} });
            const url = "https://tenant-c.example.com/hook";

            stubFetch(() => new Response("", { status: 404 }));

            for (let attempt = 0; attempt < 8; attempt += 1) {
                // eslint-disable-next-line no-await-in-loop -- sequential on purpose
                await notify.webhook({ body: {}, url });
            }

            stubFetch();

            await expect(notify.webhook({ body: {}, url })).resolves.toMatchObject({ successful: true });
        });

        it("keys chat circuits by service and destination without holding the URL", () => {
            expect.hasAssertions();

            const config: ChatConfig = { slack: {}, msteams: {} };
            const a = chatBreakerKey(config, { provider: "slack", text: "x", to: slackHook });
            const b = chatBreakerKey(config, { provider: "slack", text: "x", to: "https://hooks.slack.com/services/T9/B9/OTHER" });
            const c = chatBreakerKey(config, { provider: "msteams", text: "x", to: slackHook });

            expect(a).toBeDefined();
            expect(a).not.toBe(b);
            expect(a).not.toBe(c);
            expect(a).not.toContain("SECRET");
            expect(a).not.toContain("hooks.slack.com");
        });

        it("keys a webhook circuit by origin and path, or by the caller's own key", () => {
            expect.hasAssertions();

            const config: WebhookConfig = {};

            expect(webhookBreakerKey(config, { body: {}, url: "https://a.example.com/x?token=1" })).toBe(
                webhookBreakerKey(config, { body: {}, url: "https://a.example.com/x?token=2" }),
            );
            expect(webhookBreakerKey(config, { body: {}, url: "https://a.example.com/x" })).not.toBe(
                webhookBreakerKey(config, { body: {}, url: "https://a.example.com/y" }),
            );
            expect(webhookBreakerKey(config, { body: {}, breakerKey: "tenant-1", url: "https://a.example.com/x" })).toBe(
                webhookBreakerKey(config, { body: {}, breakerKey: "tenant-1", url: "https://b.example.com/z" }),
            );
        });
    });
});
