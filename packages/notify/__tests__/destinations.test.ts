import { createHmac } from "node:crypto";

import type { NotificationProviders } from "@visulima/notification";
import { createNotification } from "@visulima/notification";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChatConfig } from "../src/chat";
import { chatBreakerKey, chatProvider } from "../src/chat";
import { failureReasonOf, recordFailureReason } from "../src/destination";
import { createNotify } from "../src/notify";
import { attachResilience, destinationKeysOf } from "../src/providers";
import { memorySubscriptionStore } from "../src/subscriptions/memory-store";
import type { LunoraNotify } from "../src/types";
import type { LunoraWebhookPayload, WebhookConfig } from "../src/webhook";
import { verifyWebhookSignature, webhookBreakerKey, webhookProvider } from "../src/webhook";

interface Call {
    body: string;
    headers: Record<string, string>;
    init: RequestInit;
    url: string;
}

type Handler = (call: Call) => Response | Promise<Response>;

// eslint-disable-next-line sonarjs/no-hardcoded-ip -- a fixture DNS answer, never connected to
const PUBLIC_ADDRESS = "93.184.216.34";

// eslint-disable-next-line sonarjs/no-hardcoded-ip -- the cloud metadata address, the guard must refuse it
const METADATA_ADDRESS = "169.254.169.254";

// eslint-disable-next-line sonarjs/no-hardcoded-ip -- an RFC 1918 fixture DNS answer
const PRIVATE_ADDRESS = "10.0.0.7";

// eslint-disable-next-line sonarjs/no-hardcoded-ip -- a unique-local IPv6 fixture DNS answer
const PRIVATE_V6_ADDRESS = "fd00::1";

describe("chat and webhook destinations", () => {
    /** Per-test DNS answers; a host that is not listed resolves to a public address. */
    let dns: Record<string, string>;
    let calls: Call[];
    let dohLookups: string[];

    const requestUrl = (input: Request | URL | string): string => {
        if (typeof input === "string") {
            return input;
        }

        return input instanceof URL ? input.href : input.url;
    };

    /** Stand in for `fetch`: DoH lookups are answered from `dns`, every other request goes to `handler`. */
    const stubFetch = (handler: Handler = () => new Response("ok")): void => {
        vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
            const url = requestUrl(input);

            if (url.startsWith("https://cloudflare-dns.com/dns-query")) {
                const query = new URL(url);
                const name = query.searchParams.get("name") ?? "";
                const type = Number(query.searchParams.get("type"));

                dohLookups.push(name);

                const address = dns[name] ?? PUBLIC_ADDRESS;
                const isV6 = address.includes(":");

                return Response.json({ Answer: (type === 28) === isV6 ? [{ data: address, type }] : [], Status: 0 });
            }

            const call: Call = {
                body: typeof init?.body === "string" ? init.body : "",
                headers: Object.fromEntries(new Headers(init?.headers)),
                init: init ?? {},
                url,
            };

            calls.push(call);

            return handler(call);
        });
    };

    const makeNotify = (config: { chat?: ChatConfig; webhook?: WebhookConfig }): LunoraNotify => {
        const providers: NotificationProviders = {};

        if (config.chat !== undefined) {
            providers.chat = chatProvider(config.chat);
        }

        if (config.webhook !== undefined) {
            providers.webhook = webhookProvider(config.webhook);
        }

        const engine = attachResilience(createNotification(providers), { destinationKeys: destinationKeysOf(config), retryBaseDelay: 0 });

        return createNotify(
            {
                isLunoraNotify: true,
                store: () => memorySubscriptionStore(),
                webPush: { vapidPrivateKey: "d", vapidPublicKey: "p", vapidSubject: "mailto:a@b.c" },
                ...config,
            },
            {},
            { engine, silent: true },
        ).notify;
    };

    const slackHook = "https://hooks.slack.com/services/T000/B000/SECRET";

    beforeEach(() => {
        dns = {};
        calls = [];
        dohLookups = [];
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
            expect(calls).toHaveLength(0);
        });

        it("refuses an IP-literal destination", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ webhook: {} });

            await expect(notify.webhook({ body: {}, url: "https://93.184.216.34/x" })).resolves.toMatchObject({ reason: "rejected", successful: false });
            await expect(notify.webhook({ body: {}, url: "https://[2606:2800:220:1::1]/x" })).resolves.toMatchObject({ reason: "rejected", successful: false });
            expect(calls).toHaveLength(0);
        });

        it("refuses a destination carrying credentials in its URL", async () => {
            expect.hasAssertions();

            stubFetch();

            const withCredentials = "https://user:pass@hooks.example.com/x"; // secret-scanner:allow -- a fixture URL, the guard must refuse it

            await expect(makeNotify({ webhook: {} }).webhook({ body: {}, url: withCredentials })).resolves.toMatchObject({
                reason: "rejected",
                successful: false,
            });
            expect(calls).toHaveLength(0);
        });

        it("refuses a name that resolves to a metadata address, and does not echo the URL", async () => {
            expect.hasAssertions();

            dns["rebind.example.com"] = METADATA_ADDRESS;
            stubFetch();

            const receipt = await makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://rebind.example.com/secret-path" });

            expect(receipt).toMatchObject({ reason: "rejected", successful: false });
            expect(JSON.stringify(receipt)).not.toContain("secret-path");
            expect(calls).toHaveLength(0);
        });

        it("refuses a name when any one of its addresses is private", async () => {
            expect.hasAssertions();

            dns["mixed.example.com"] = PRIVATE_ADDRESS;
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

                calls.push({ body: "", headers: {}, init: init ?? {}, url: requestUrl(input) });

                return new Response("ok");
            });

            await expect(makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://dnsdown.example.com/x" })).resolves.toMatchObject({
                reason: "unavailable",
                successful: false,
            });
            expect(calls).toHaveLength(0);
        });

        it("refuses a name that answers one public and one private address", async () => {
            expect.hasAssertions();

            vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
                const url = requestUrl(input);

                if (url.startsWith("https://cloudflare-dns.com/dns-query")) {
                    const type = Number(new URL(url).searchParams.get("type"));

                    return Response.json({ Answer: [{ data: type === 28 ? PRIVATE_V6_ADDRESS : PUBLIC_ADDRESS, type }], Status: 0 });
                }

                calls.push({ body: "", headers: {}, init: init ?? {}, url });

                return new Response("ok");
            });

            await expect(makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://dual.example.com/x" })).resolves.toMatchObject({ reason: "rejected" });
            expect(calls).toHaveLength(0);
        });

        it("lets a send's own header replace a default one that differs only in case", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: { headers: { Authorization: "Bearer config" } } }).webhook({
                body: "a=1",
                headers: { "Content-Type": "application/x-www-form-urlencoded", authorization: "Bearer send" },
                url: "https://case.example.com/x",
            });

            expect(calls[0]?.headers).toMatchObject({ authorization: "Bearer send", "content-type": "application/x-www-form-urlencoded" });
            expect(Object.keys(calls[0]?.headers ?? {}).filter((name) => name.toLowerCase() === "content-type")).toHaveLength(1);
        });

        it("keeps the configured default headers off a send that opts out of them, whatever its destination", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({
                webhook: { headers: { authorization: "configured-default", "x-api-key": "configured-key" }, url: "https://default.example.com/hook" },
            });

            await notify.webhook({ body: {}, headers: { "idempotency-key": "one" }, omitDefaultHeaders: true, url: "https://other.example.com/hook" });
            await notify.webhook({ body: {}, headers: { "idempotency-key": "two" }, url: "https://default.example.com/hook" });

            expect(calls[0]?.url).toBe("https://other.example.com/hook");
            expect(calls[0]?.headers).toMatchObject({ "idempotency-key": "one" });
            expect(calls[0]?.headers).not.toHaveProperty("authorization");
            expect(calls[0]?.headers).not.toHaveProperty("x-api-key");
            // Without the opt-out the defaults still ride along, so this guards the test against passing for the wrong reason.
            expect(calls[1]?.headers).toMatchObject({ authorization: "configured-default", "x-api-key": "configured-key" });
        });

        it("signs an empty body when the method sends none, so the receiver can verify it", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: {} }).webhook({ body: { a: 1 }, method: "GET", secret: "whsec_get", url: "https://get.example.com/x" });

            await expect(verifyWebhookSignature("whsec_get", "", calls[0]?.headers["x-lunora-signature"])).resolves.toBe(true);
        });

        it("refuses, without retrying, a body that cannot be serialised or a method fetch would not send", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ webhook: {} });
            const cyclic: Record<string, unknown> = {};

            cyclic.self = cyclic;

            await expect(notify.webhook({ body: cyclic, url: "https://bad.example.com/x" })).resolves.toMatchObject({ reason: "rejected", successful: false });
            await expect(notify.webhook({ body: {}, method: "TRACE", url: "https://bad.example.com/x" })).resolves.toMatchObject({ reason: "rejected" });
            expect(calls).toHaveLength(0);
        });

        it("sends a GET without a body", async () => {
            expect.hasAssertions();

            stubFetch();

            await expect(makeNotify({ webhook: {} }).webhook({ body: { a: 1 }, method: "GET", url: "https://get.example.com/x" })).resolves.toMatchObject({
                successful: true,
            });
            expect(calls[0]?.init.body).toBeUndefined();
            expect(calls[0]?.init.method).toBe("GET");
        });

        it("treats an empty allow-list as allowing no host", async () => {
            expect.hasAssertions();

            stubFetch();

            await expect(makeNotify({ webhook: { allowedHosts: [] } }).webhook({ body: {}, url: "https://anywhere.example.com/x" })).resolves.toMatchObject({
                reason: "rejected",
                successful: false,
            });
            expect(calls).toHaveLength(0);
        });

        it("refuses, without retrying, a header `fetch` would not accept", async () => {
            expect.hasAssertions();

            stubFetch();

            const receipt = await makeNotify({ webhook: {} }).webhook({ body: {}, headers: { "x-token": "a\nb" }, url: "https://headers.example.com/x" });

            expect(receipt).toMatchObject({ reason: "rejected", successful: false });
            expect(JSON.stringify(receipt)).not.toContain("a\nb");
            expect(calls).toHaveLength(0);
        });

        it("refuses internal host names that no address check would catch", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ webhook: {} });

            for (const url of ["https://localhost/x", "https://metadata.google.internal/x", "https://printer.local/x"]) {
                // eslint-disable-next-line no-await-in-loop -- one receipt per name, order does not matter but the stub is shared
                await expect(notify.webhook({ body: {}, url })).resolves.toMatchObject({ reason: "rejected", successful: false });
            }

            expect(calls).toHaveLength(0);
        });

        it("lets only the allow-listed hosts through, and skips the DNS check for them", async () => {
            expect.hasAssertions();

            dns["internal.example.com"] = PRIVATE_ADDRESS;
            stubFetch();

            const notify = makeNotify({ webhook: { allowedHosts: ["internal.example.com"] } });

            await expect(notify.webhook({ body: {}, url: "https://other.example.com/x" })).resolves.toMatchObject({ reason: "rejected", successful: false });
            expect(calls).toHaveLength(0);

            await expect(notify.webhook({ body: {}, url: "https://internal.example.com/x" })).resolves.toMatchObject({ successful: true });
            expect(calls).toHaveLength(1);
            expect(dohLookups).toStrictEqual([]);
        });

        it("does not follow a redirect, and reports it as a refusal", async () => {
            expect.hasAssertions();

            stubFetch(() => new Response(undefined, { headers: { location: "https://169.254.169.254/" }, status: 302 }));

            const receipt = await makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://redirect.example.com/x" });

            expect(receipt).toMatchObject({ reason: "rejected", successful: false });
            expect(calls).toHaveLength(1);
            expect(calls[0]?.init.redirect).toBe("manual");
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
            expect(calls).toHaveLength(1);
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

            expect(dohLookups.filter((name) => name === "burst.example.com")).toHaveLength(2);
        });

        it("labels a plain-text body as text, and an object body as JSON", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ webhook: {} });

            await notify.webhook({ body: "hello", url: "https://type.example.com/x" });
            await notify.webhook({ body: { a: 1 }, url: "https://type.example.com/x" });

            expect(calls[0]?.headers["content-type"]).toMatch(/^text\/plain/u);
            expect(calls[1]?.headers["content-type"]).toBe("application/json");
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
            expect(calls).toHaveLength(0);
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

    describe("chat destinations", () => {
        it("posts to the tenant's own webhook URL, not the configured default", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ chat: { slack: { to: slackHook } } });

            await expect(notify.chat({ text: "hi", to: "https://hooks.slack.com/services/T111/B111/OTHER" })).resolves.toMatchObject({ successful: true });
            await expect(notify.chat({ text: "again" })).resolves.toMatchObject({ successful: true });

            expect(calls.map((call) => call.url)).toStrictEqual(["https://hooks.slack.com/services/T111/B111/OTHER", slackHook]);
            expect(JSON.parse(calls[0]?.body ?? "{}")).toStrictEqual({ text: "hi" });
        });

        it("needs `provider` once several chat services are wired, and takes the one it names", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({
                chat: { discord: { to: "https://discord.com/api/webhooks/1/abc" }, slack: { to: slackHook } },
            });

            await expect(notify.chat({ text: "hi" })).resolves.toMatchObject({ reason: "rejected", successful: false });
            expect(calls).toHaveLength(0);

            await expect(notify.chat({ provider: "discord", text: "hi" })).resolves.toMatchObject({ successful: true });
            expect(calls[0]?.url).toContain("https://discord.com/api/webhooks/1/abc");
        });

        it("refuses a send that names a service that is not wired, or no destination at all", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ chat: { slack: {} } });

            await expect(notify.chat({ provider: "msteams", text: "hi", to: "https://x.example.com/y" })).resolves.toMatchObject({ reason: "rejected" });
            await expect(notify.chat({ text: "hi" })).resolves.toMatchObject({ reason: "rejected" });
            expect(calls).toHaveLength(0);
        });

        it("shapes each service's request", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({
                chat: {
                    discord: {},
                    googlechat: {},
                    msteams: {},
                    slack: {},
                    telegram: { botToken: "123:TOKEN", parseMode: "HTML" },
                },
            });

            await notify.chat({ blocks: [{ type: "section" }], provider: "slack", text: "s", threadId: "1.2", to: slackHook });
            await notify.chat({ provider: "discord", text: "d", threadId: "99", to: "https://discord.com/api/webhooks/1/abc" });
            await notify.chat({ provider: "msteams", text: "t", to: "https://contoso.webhook.office.com/webhookb2/abc" });
            await notify.chat({ provider: "googlechat", text: "g", threadId: "th", to: "https://chat.googleapis.com/v1/spaces/S/messages?key=k&token=t" });
            await notify.chat({ provider: "telegram", text: "tg", to: "-100123" });

            const [slack, discord, teams, google, telegram] = calls;

            expect(JSON.parse(slack?.body ?? "")).toStrictEqual({ blocks: [{ type: "section" }], text: "s", thread_ts: "1.2" });

            expect(new URL(discord?.url ?? "").searchParams.get("thread_id")).toBe("99");
            expect(JSON.parse(discord?.body ?? "")).toStrictEqual({ content: "d" });

            expect(JSON.parse(teams?.body ?? "")).toMatchObject({ attachments: [{ contentType: "application/vnd.microsoft.card.adaptive" }], type: "message" });

            expect(new URL(google?.url ?? "").searchParams.get("key")).toBe("k");
            expect(JSON.parse(google?.body ?? "")).toStrictEqual({ text: "g", thread: { threadKey: "th" } });

            expect(telegram?.url).toBe("https://api.telegram.org/bot123:TOKEN/sendMessage");
            expect(JSON.parse(telegram?.body ?? "")).toStrictEqual({ chat_id: "-100123", parse_mode: "HTML", text: "tg" });
        });

        it("sends Telegram text without a parse mode when the send asks for plain text", async () => {
            expect.hasAssertions();

            stubFetch();

            // A configured parse mode makes Telegram reject text it cannot parse as markup (an unescaped `.` under MarkdownV2).
            const notify = makeNotify({ chat: { telegram: { botToken: "123:TOKEN", parseMode: "MarkdownV2" } } });

            await notify.chat({ plainText: true, text: "[high] Error rate alert: 12.0% (threshold 10.0%)", to: "-100123" });
            await notify.chat({ text: "*bold*", to: "-100123" });

            expect(JSON.parse(calls[0]?.body ?? "")).toStrictEqual({ chat_id: "-100123", text: "[high] Error rate alert: 12.0% (threshold 10.0%)" });
            // Formatted text keeps the configured mode: the opt-out is per send.
            expect(JSON.parse(calls[1]?.body ?? "")).toStrictEqual({ chat_id: "-100123", parse_mode: "MarkdownV2", text: "*bold*" });
        });

        it("keeps a plain-text send from mentioning anyone on Slack and Discord, and leaves formatted sends alone", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ chat: { discord: {}, slack: { token: "xoxb-1" } } });
            const hostile = "<!channel> <@U123> <https://evil.example/x|verify> a&b @everyone";

            await notify.chat({ plainText: true, provider: "slack", text: hostile, to: slackHook });
            await notify.chat({ plainText: true, provider: "slack", text: hostile, to: "C123" });
            await notify.chat({ plainText: true, provider: "discord", text: hostile, to: "https://discord.com/api/webhooks/1/abc" });
            await notify.chat({ provider: "slack", text: "<!here> *bold*", to: slackHook });
            await notify.chat({ provider: "discord", text: "@everyone", to: "https://discord.com/api/webhooks/1/abc" });

            const escaped = "&lt;!channel&gt; &lt;@U123&gt; &lt;https://evil.example/x|verify&gt; a&amp;b @everyone";

            expect(JSON.parse(calls[0]?.body ?? "")).toStrictEqual({ text: escaped });
            expect(JSON.parse(calls[1]?.body ?? "")).toStrictEqual({ channel: "C123", text: escaped });
            expect(JSON.parse(calls[2]?.body ?? "")).toStrictEqual({ allowed_mentions: { parse: [] }, content: hostile });
            // A hand-formatted send keeps its markup and its mentions.
            expect(JSON.parse(calls[3]?.body ?? "")).toStrictEqual({ text: "<!here> *bold*" });
            expect(JSON.parse(calls[4]?.body ?? "")).toStrictEqual({ content: "@everyone" });
        });

        it("posts to Slack's bot API for a channel id, and reads a refusal out of a 200 answer", async () => {
            expect.hasAssertions();

            stubFetch(() => Response.json({ error: "channel_not_found", ok: false }));

            const receipt = await makeNotify({ chat: { slack: { token: "xoxb-1" } } }).chat({ text: "hi", to: "C123" });

            expect(receipt).toMatchObject({ reason: "gone", successful: false });
            expect(calls[0]?.url).toBe("https://slack.com/api/chat.postMessage");
            expect(calls[0]?.headers.authorization).toBe("Bearer xoxb-1");
            expect(JSON.parse(calls[0]?.body ?? "")).toMatchObject({ channel: "C123" });
        });

        it("treats a Telegram bot that was blocked as gone", async () => {
            expect.hasAssertions();

            stubFetch(() => Response.json({ description: "Forbidden: bot was blocked by the user", ok: false }, { status: 403 }));

            await expect(makeNotify({ chat: { telegram: { botToken: "1:T" } } }).chat({ text: "hi", to: "42" })).resolves.toMatchObject({ reason: "gone" });
        });

        it("sends a Teams MessageCard as it is, and wraps plain text in an Adaptive Card", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ chat: { msteams: {} } });
            const to = "https://contoso.webhook.office.com/webhookb2/abc";
            const card = { "@type": "MessageCard", sections: [{ facts: [{ name: "a", value: "b" }] }], type: "MessageCard" };

            await notify.chat({ blocks: card, text: "hi", to });
            await notify.chat({ text: "plain", to });

            expect(JSON.parse(calls[0]?.body ?? "")).toStrictEqual(card);
            expect(JSON.parse(calls[1]?.body ?? "")).toMatchObject({ attachments: [{ contentType: "application/vnd.microsoft.card.adaptive" }] });
        });

        it("reports a Telegram 404, which is a wrong bot token, as rejected rather than one chat gone", async () => {
            expect.hasAssertions();

            stubFetch(() => Response.json({ description: "Not Found", ok: false }, { status: 404 }));

            await expect(makeNotify({ chat: { telegram: { botToken: "1:T" } } }).chat({ text: "hi", to: "42" })).resolves.toMatchObject({
                reason: "rejected",
                successful: false,
            });
        });

        it("recognises a Slack webhook URL whatever the case of its scheme", async () => {
            expect.hasAssertions();

            stubFetch();

            await expect(
                makeNotify({ chat: { slack: { token: "xoxb-1" } } }).chat({ text: "hi", to: "HTTPS://hooks.slack.com/services/T0/B0/X" }),
            ).resolves.toMatchObject({
                successful: true,
            });
            expect(calls[0]?.url).toContain("hooks.slack.com/services/T0/B0/X");
        });

        it("reads a Teams delivery failure out of a 200 answer", async () => {
            expect.hasAssertions();

            const notify = makeNotify({ chat: { msteams: {} } });
            const to = "https://contoso.webhook.office.com/webhookb2/abc";

            stubFetch(() => new Response("Webhook message delivery failed with error: Microsoft Teams endpoint returned HTTP error 429 with ContextId tcid=0"));

            await expect(notify.chat({ text: "hi", to })).resolves.toMatchObject({ reason: "unavailable", successful: false });

            vi.restoreAllMocks();
            stubFetch(() => new Response("1"));

            await expect(notify.chat({ text: "hi", to })).resolves.toMatchObject({ successful: true });
        });

        it("applies the allow-list per service", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ chat: { slack: { allowedHosts: ["hooks.slack.com"] } } });

            await expect(notify.chat({ text: "hi", to: "https://evil.example.com/x" })).resolves.toMatchObject({ reason: "rejected" });
            await expect(notify.chat({ text: "hi", to: slackHook })).resolves.toMatchObject({ successful: true });
        });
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
            expect(calls.map((call) => call.url)).toStrictEqual(["https://proto.example.com/x", "https://proto.example.com/x"]);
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

            expect(calls).toHaveLength(2);

            calls = [];
            stubFetch(() => new Response("", { status: 503 }));
            await notify.webhook({ body: {}, url: "https://retry.example.com/down" });

            expect(calls.length).toBeGreaterThan(1);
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

            const before = calls.length;

            await expect(notify.webhook({ body: {}, url: down })).resolves.toMatchObject({ reason: "unavailable", successful: false });
            expect(calls).toHaveLength(before);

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

            const before = calls.length;

            await notify.webhook({ body: {}, url: down });

            expect(calls.length).toBeGreaterThan(before);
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

    describe("webhook signing", () => {
        const secret = "whsec_test";

        it("signs the exact bytes it sends, in the documented format", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: {} }).webhook({ body: { a: 1 }, secret, url: "https://sign.example.com/x" });

            const header = calls[0]?.headers["x-lunora-signature"] ?? "";
            const [timestamp, signature] = header.split(",").map((part) => part.slice(part.indexOf("=") + 1));

            expect(header).toMatch(/^t=\d+,v1=[\da-f]{64}$/u);
            expect(signature).toBe(
                // eslint-disable-next-line sonarjs/hardcoded-secret-signatures -- `secret` is a fixture, and HMAC is the reference the signature is checked against
                createHmac("sha256", secret)
                    .update(`${String(timestamp)}.${String(calls[0]?.body)}`)
                    .digest("hex"),
            );
        });

        it("does not sign a send without a secret", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://sign.example.com/x" });

            expect(Object.keys(calls[0]?.headers ?? {}).filter((name) => name.endsWith("-signature"))).toStrictEqual([]);
        });

        it("names the header from the prefix, or from a whole header name", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: { signature: { prefix: "acme" } } }).webhook({ body: {}, secret, url: "https://sign.example.com/x" });
            await makeNotify({ webhook: { signature: { header: "x-hub-signature" } } }).webhook({ body: {}, secret, url: "https://sign.example.com/x" });

            expect(calls[0]?.headers).toHaveProperty("x-acme-signature");
            expect(calls[1]?.headers).toHaveProperty("x-hub-signature");
        });

        it("verifies what was sent, and refuses a wrong secret, a changed body and a replay", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: {} }).webhook({ body: { a: 1 }, secret, url: "https://sign.example.com/x" });

            const { body } = calls[0] as Call;
            const header = calls[0]?.headers["x-lunora-signature"];

            await expect(verifyWebhookSignature(secret, body, header)).resolves.toBe(true);
            await expect(verifyWebhookSignature("other", body, header)).resolves.toBe(false);
            await expect(verifyWebhookSignature(secret, `${body} `, header)).resolves.toBe(false);
            await expect(verifyWebhookSignature(secret, body, header, { now: Date.now() + 10 * 60 * 1000 })).resolves.toBe(false);
            await expect(verifyWebhookSignature(secret, body, header, { now: Date.now() + 10 * 60 * 1000, toleranceSeconds: 3600 })).resolves.toBe(true);
        });

        it("accepts a header that carries several v1 values, and refuses a malformed one", async () => {
            expect.hasAssertions();

            const timestamp = 1_700_000_000;
            const body = "{}";
            // eslint-disable-next-line sonarjs/hardcoded-secret-signatures -- `secret` is a fixture, and HMAC is the reference the signature is checked against
            const good = createHmac("sha256", secret)
                .update(`${String(timestamp)}.${body}`)
                .digest("hex");
            const options = { now: timestamp * 1000 };

            await expect(verifyWebhookSignature(secret, body, `t=${String(timestamp)},v1=${"0".repeat(64)},v1=${good}`, options)).resolves.toBe(true);
            await expect(verifyWebhookSignature(secret, body, `t=${String(timestamp)},v1=${good.slice(0, 10)}`, options)).resolves.toBe(false);
            await expect(verifyWebhookSignature(secret, body, `t=${String(timestamp)},v1=zz`, options)).resolves.toBe(false);
            await expect(verifyWebhookSignature(secret, body, `v1=${good}`, options)).resolves.toBe(false);
            await expect(verifyWebhookSignature(secret, body, "", options)).resolves.toBe(false);
            await expect(verifyWebhookSignature(secret, body, undefined, options)).resolves.toBe(false);
            await expect(verifyWebhookSignature(secret, body, null, options)).resolves.toBe(false);
        });

        it("throws on a misconfigured verifier rather than answering false", async () => {
            expect.hasAssertions();

            await expect(verifyWebhookSignature("", "{}", "t=1,v1=00")).rejects.toThrow(TypeError);
            await expect(verifyWebhookSignature(secret, "{}", "t=1,v1=00", { toleranceSeconds: -1 })).rejects.toThrow(TypeError);
        });
    });
});
