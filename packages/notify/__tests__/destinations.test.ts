import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { verifyWebhookSignature } from "../src/webhook";
import { FetchStub, makeNotify, METADATA_ADDRESS, PRIVATE_ADDRESS, PRIVATE_V6_ADDRESS, PUBLIC_ADDRESS, requestUrl, slackHook } from "./helpers";

describe("chat and webhook destinations", () => {
    const stub = new FetchStub();
    const { stubFetch } = stub;

    beforeEach(() => {
        stub.reset();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe("destination guard", () => {
        it("refuses a plain-http destination without contacting it", async () => {
            expect.hasAssertions();

            stubFetch();

            const receipt = await makeNotify({ webhook: {} }).webhook({ body: {}, url: "http://hooks.example.com/x" });

            expect(receipt).toMatchObject({ reason: "rejected", successful: false });
            expect(stub.calls).toHaveLength(0);
        });

        it("refuses an IP-literal destination", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ webhook: {} });

            await expect(notify.webhook({ body: {}, url: "https://93.184.216.34/x" })).resolves.toMatchObject({ reason: "rejected", successful: false });
            await expect(notify.webhook({ body: {}, url: "https://[2606:2800:220:1::1]/x" })).resolves.toMatchObject({ reason: "rejected", successful: false });
            expect(stub.calls).toHaveLength(0);
        });

        it("refuses a destination carrying credentials in its URL", async () => {
            expect.hasAssertions();

            stubFetch();

            const withCredentials = "https://user:pass@hooks.example.com/x"; // secret-scanner:allow -- a fixture URL, the guard must refuse it

            await expect(makeNotify({ webhook: {} }).webhook({ body: {}, url: withCredentials })).resolves.toMatchObject({
                reason: "rejected",
                successful: false,
            });
            expect(stub.calls).toHaveLength(0);
        });

        it("refuses a name that resolves to a metadata address, and does not echo the URL", async () => {
            expect.hasAssertions();

            stub.dns["rebind.example.com"] = METADATA_ADDRESS;
            stubFetch();

            const receipt = await makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://rebind.example.com/secret-path" });

            expect(receipt).toMatchObject({ reason: "rejected", successful: false });
            expect(JSON.stringify(receipt)).not.toContain("secret-path");
            expect(stub.calls).toHaveLength(0);
        });

        it("refuses a name when any one of its addresses is private", async () => {
            expect.hasAssertions();

            stub.dns["mixed.example.com"] = PRIVATE_ADDRESS;
            stubFetch();

            await expect(makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://mixed.example.com/x" })).resolves.toMatchObject({ reason: "rejected" });
        });

        it("retries later, rather than refusing for good, when the DNS lookup itself fails", async () => {
            expect.hasAssertions();

            // Only the DoH lookup is down: the destination itself would answer, so a send that went ahead would succeed.
            vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
                if (requestUrl(input).startsWith("https://cloudflare-dns.com/dns-query")) {
                    throw new Error("offline");
                }

                stub.calls.push({ body: "", headers: {}, init: init ?? {}, url: requestUrl(input) });

                return new Response("ok");
            });

            await expect(makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://dnsdown.example.com/x" })).resolves.toMatchObject({
                reason: "unavailable",
                successful: false,
            });
            expect(stub.calls).toHaveLength(0);
        });

        it("refuses a name that answers one public and one private address", async () => {
            expect.hasAssertions();

            vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
                const url = requestUrl(input);

                if (url.startsWith("https://cloudflare-dns.com/dns-query")) {
                    const type = Number(new URL(url).searchParams.get("type"));

                    return Response.json({ Answer: [{ data: type === 28 ? PRIVATE_V6_ADDRESS : PUBLIC_ADDRESS, type }], Status: 0 });
                }

                stub.calls.push({ body: "", headers: {}, init: init ?? {}, url });

                return new Response("ok");
            });

            await expect(makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://dual.example.com/x" })).resolves.toMatchObject({ reason: "rejected" });
            expect(stub.calls).toHaveLength(0);
        });

        it("lets a send's own header replace a default one that differs only in case", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: { headers: { Authorization: "Bearer config" }, url: "https://case.example.com/default" } }).webhook({
                body: "a=1",
                headers: { "Content-Type": "application/x-www-form-urlencoded", authorization: "Bearer send" },
                url: "https://case.example.com/x",
            });

            expect(stub.calls[0]?.headers).toMatchObject({ authorization: "Bearer send", "content-type": "application/x-www-form-urlencoded" });
            expect(Object.keys(stub.calls[0]?.headers ?? {}).filter((name) => name.toLowerCase() === "content-type")).toHaveLength(1);
        });

        it("keeps the configured default headers off a send that opts out of them, even on the default origin", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({
                webhook: { headers: { authorization: "configured-default", "x-api-key": "configured-key" }, url: "https://default.example.com/hook" },
            });

            await notify.webhook({ body: {}, headers: { "idempotency-key": "one" }, omitDefaultHeaders: true, url: "https://default.example.com/tenant" });
            await notify.webhook({ body: {}, headers: { "idempotency-key": "two" }, url: "https://default.example.com/tenant" });

            expect(stub.calls[0]?.headers).toMatchObject({ "idempotency-key": "one" });
            expect(stub.calls[0]?.headers).not.toHaveProperty("authorization");
            expect(stub.calls[0]?.headers).not.toHaveProperty("x-api-key");
            // Without the opt-out the same destination gets the defaults, so the opt-out is what kept them off the first.
            expect(stub.calls[1]?.headers).toMatchObject({ authorization: "configured-default", "x-api-key": "configured-key" });
        });

        it("sends the configured default headers only to the configured url's origin", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ webhook: { headers: { authorization: "configured-default" }, url: "https://ops.example.com/hook" } });

            await notify.webhook({ body: {}, secret: "whsec_tenant", url: "https://tenant.example.net/hook" });
            await notify.webhook({ body: {}, url: "https://ops.example.com.tenant.example.net/hook" });
            await notify.webhook({ body: {}, url: "https://ops.example.com:8443/hook" });

            await notify.webhook({ body: {}, url: "https://OPS.example.com:443/other" });
            await notify.webhook({ body: {} });

            expect(stub.calls.slice(0, 3).map((call) => call.headers.authorization)).toStrictEqual([undefined, undefined, undefined]);
            // The default origin, however it is spelled, and the default url itself still get them.
            expect(stub.calls.slice(3).map((call) => [call.url, call.headers.authorization])).toStrictEqual([
                ["https://ops.example.com/other", "configured-default"],
                ["https://ops.example.com/hook", "configured-default"],
            ]);
        });

        it("sends no default headers when no default url is configured", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: { headers: { authorization: "configured-default" } } }).webhook({ body: {}, url: "https://any.example.com/hook" });

            expect(stub.calls[0]?.url).toBe("https://any.example.com/hook");
            expect(stub.calls[0]?.headers).not.toHaveProperty("authorization");
        });

        it("signs an empty body when the method sends none, so the receiver can verify it", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: {} }).webhook({ body: { a: 1 }, method: "GET", secret: "whsec_get", url: "https://get.example.com/x" });

            await expect(verifyWebhookSignature("whsec_get", "", stub.calls[0]?.headers["x-lunora-signature"])).resolves.toBe(true);
        });

        it("refuses, without retrying, a body that cannot be serialised or a method fetch would not send", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ webhook: {} });
            const cyclic: Record<string, unknown> = {};

            cyclic.self = cyclic;

            await expect(notify.webhook({ body: cyclic, url: "https://bad.example.com/x" })).resolves.toMatchObject({ reason: "rejected", successful: false });
            await expect(notify.webhook({ body: {}, method: "TRACE", url: "https://bad.example.com/x" })).resolves.toMatchObject({ reason: "rejected" });
            expect(stub.calls).toHaveLength(0);
        });

        it("sends a GET without a body", async () => {
            expect.hasAssertions();

            stubFetch();

            await expect(makeNotify({ webhook: {} }).webhook({ body: { a: 1 }, method: "GET", url: "https://get.example.com/x" })).resolves.toMatchObject({
                successful: true,
            });
            expect(stub.calls[0]?.init.body).toBeUndefined();
            expect(stub.calls[0]?.init.method).toBe("GET");
        });

        it("treats an empty allow-list as allowing no host", async () => {
            expect.hasAssertions();

            stubFetch();

            await expect(makeNotify({ webhook: { allowedHosts: [] } }).webhook({ body: {}, url: "https://anywhere.example.com/x" })).resolves.toMatchObject({
                reason: "rejected",
                successful: false,
            });
            expect(stub.calls).toHaveLength(0);
        });

        it("refuses, without retrying, a header `fetch` would not accept", async () => {
            expect.hasAssertions();

            stubFetch();

            const receipt = await makeNotify({ webhook: {} }).webhook({ body: {}, headers: { "x-token": "a\nb" }, url: "https://headers.example.com/x" });

            expect(receipt).toMatchObject({ reason: "rejected", successful: false });
            expect(JSON.stringify(receipt)).not.toContain("a\nb");
            expect(stub.calls).toHaveLength(0);
        });

        it("refuses internal host names that no address check would catch", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ webhook: {} });

            for (const url of ["https://localhost/x", "https://metadata.google.internal/x", "https://printer.local/x"]) {
                // eslint-disable-next-line no-await-in-loop -- one receipt per name, order does not matter but the stub is shared
                await expect(notify.webhook({ body: {}, url })).resolves.toMatchObject({ reason: "rejected", successful: false });
            }

            expect(stub.calls).toHaveLength(0);
        });

        it("lets only the allow-listed hosts through, and skips the DNS check for them", async () => {
            expect.hasAssertions();

            stub.dns["internal.example.com"] = PRIVATE_ADDRESS;
            stubFetch();

            const notify = makeNotify({ webhook: { allowedHosts: ["internal.example.com"] } });

            await expect(notify.webhook({ body: {}, url: "https://other.example.com/x" })).resolves.toMatchObject({ reason: "rejected", successful: false });
            expect(stub.calls).toHaveLength(0);

            await expect(notify.webhook({ body: {}, url: "https://internal.example.com/x" })).resolves.toMatchObject({ successful: true });
            expect(stub.calls).toHaveLength(1);
            expect(stub.dohLookups).toStrictEqual([]);
        });

        it("does not follow a redirect, and reports it as a refusal", async () => {
            expect.hasAssertions();

            stubFetch(() => new Response(undefined, { headers: { location: "https://169.254.169.254/" }, status: 302 }));

            const receipt = await makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://redirect.example.com/x" });

            expect(receipt).toMatchObject({ reason: "rejected", successful: false });
            expect(stub.calls).toHaveLength(1);
            expect(stub.calls[0]?.init.redirect).toBe("manual");
        });

        it("gives up on a destination that does not answer within the timeout", async () => {
            expect.hasAssertions();

            stubFetch(
                async ({ init }) =>
                    new Promise<Response>((_resolve, reject) => {
                        init.signal?.addEventListener("abort", () => {
                            reject(init.signal?.reason as DOMException);
                        });
                    }),
            );

            const receipt = await makeNotify({ webhook: { timeoutMs: 5 } }).webhook({ body: {}, url: "https://slow.example.com/x" });

            expect(receipt).toMatchObject({ reason: "unavailable", successful: false });
            expect(JSON.stringify(receipt)).toContain("timed out");
        });

        it("counts a 2xx whose body stalls as accepted, and sends the message once", async () => {
            expect.hasAssertions();

            // A fresh stream per call, in case the send were retried: a stream can be wrapped once.
            stubFetch(
                () =>
                    new Response(
                        new ReadableStream<Uint8Array>({
                            start: (controller) => {
                                controller.enqueue(new TextEncoder().encode("par"));
                            },
                        }),
                        { status: 200 },
                    ),
            );

            await expect(makeNotify({ webhook: { timeoutMs: 5 } }).webhook({ body: {}, url: "https://stall.example.com/x" })).resolves.toMatchObject({
                successful: true,
            });
            expect(stub.calls).toHaveLength(1);
        });

        it("classifies a failure status by its code even when its body stalls", async () => {
            expect.hasAssertions();

            stubFetch(
                () =>
                    new Response(
                        new ReadableStream<Uint8Array>({
                            start: (controller) => {
                                controller.enqueue(new TextEncoder().encode("par"));
                            },
                        }),
                        { status: 410 },
                    ),
            );

            await expect(makeNotify({ webhook: { timeoutMs: 5 } }).webhook({ body: {}, url: "https://stall.example.com/gone" })).resolves.toMatchObject({
                reason: "gone",
                successful: false,
            });
        });

        it("looks a new host up once for a burst of sends", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ webhook: {} });

            await Promise.all(Array.from({ length: 5 }, async () => notify.webhook({ body: {}, url: "https://burst.example.com/x" })));

            expect(stub.dohLookups.filter((name) => name === "burst.example.com")).toHaveLength(2);
        });

        it("labels a plain-text body as text, and an object body as JSON", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ webhook: {} });

            await notify.webhook({ body: "hello", url: "https://type.example.com/x" });
            await notify.webhook({ body: { a: 1 }, url: "https://type.example.com/x" });

            expect(stub.calls[0]?.headers["content-type"]).toMatch(/^text\/plain/u);
            expect(stub.calls[1]?.headers["content-type"]).toBe("application/json");
        });

        it("refuses a chat message whose blocks cannot be serialised, without retrying", async () => {
            expect.hasAssertions();

            stubFetch();

            const cyclic: Record<string, unknown> = {};

            cyclic.self = cyclic;

            await expect(makeNotify({ chat: { slack: {} } }).chat({ blocks: cyclic, text: "hi", to: slackHook })).resolves.toMatchObject({
                reason: "rejected",
                successful: false,
            });
            expect(stub.calls).toHaveLength(0);
        });

        it("stops reading a response at the body cap", async () => {
            expect.hasAssertions();

            let pulls = 0;
            const body = new ReadableStream<Uint8Array>({
                pull: (controller) => {
                    pulls += 1;
                    controller.enqueue(new Uint8Array(1024));

                    if (pulls >= 1000) {
                        controller.close();
                    }
                },
            });

            stubFetch(() => new Response(body, { status: 500 }));

            const receipt = await makeNotify({ webhook: { maxResponseBytes: 16 } }).webhook({ body: {}, url: "https://big.example.com/x" });

            expect(receipt).toMatchObject({ reason: "unavailable", successful: false });
            expect(pulls).toBeLessThan(10);
        });
    });
});
