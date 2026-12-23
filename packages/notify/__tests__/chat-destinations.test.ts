import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

    describe("chat destinations", () => {
        it("posts to the tenant's own webhook URL, not the configured default", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ chat: { slack: { to: slackHook } } });

            await expect(notify.chat({ text: "hi", to: "https://hooks.slack.com/services/T111/B111/OTHER" })).resolves.toMatchObject({ successful: true });
            await expect(notify.chat({ text: "again" })).resolves.toMatchObject({ successful: true });

            expect(stub.calls.map((call) => call.url)).toStrictEqual(["https://hooks.slack.com/services/T111/B111/OTHER", slackHook]);
            expect(JSON.parse(stub.calls[0]?.body ?? "{}")).toStrictEqual({ text: "hi" });
        });

        it("needs `provider` once several chat services are wired, and takes the one it names", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({
                chat: { discord: { to: "https://discord.com/api/webhooks/1/abc" }, slack: { to: slackHook } },
            });

            await expect(notify.chat({ text: "hi" })).resolves.toMatchObject({ reason: "rejected", successful: false });
            expect(stub.calls).toHaveLength(0);

            await expect(notify.chat({ provider: "discord", text: "hi" })).resolves.toMatchObject({ successful: true });
            expect(stub.calls[0]?.url).toContain("https://discord.com/api/webhooks/1/abc");
        });

        it("refuses a send that names a service that is not wired, or no destination at all", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ chat: { slack: {} } });

            await expect(notify.chat({ provider: "msteams", text: "hi", to: "https://x.example.com/y" })).resolves.toMatchObject({ reason: "rejected" });
            await expect(notify.chat({ text: "hi" })).resolves.toMatchObject({ reason: "rejected" });
            expect(stub.calls).toHaveLength(0);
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

            const [slack, discord, teams, google, telegram] = stub.calls;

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

            expect(JSON.parse(stub.calls[0]?.body ?? "")).toStrictEqual({ chat_id: "-100123", text: "[high] Error rate alert: 12.0% (threshold 10.0%)" });
            // Formatted text keeps the configured mode: the opt-out is per send.
            expect(JSON.parse(stub.calls[1]?.body ?? "")).toStrictEqual({ chat_id: "-100123", parse_mode: "MarkdownV2", text: "*bold*" });
        });

        it("keeps a plain-text send from mentioning anyone on Slack and Discord, and leaves formatted sends alone", async () => {
            expect.hasAssertions();

            stubFetch();

            const notify = makeNotify({ chat: { discord: {}, slack: { channels: ["C123"], token: "xoxb-1" } } });
            const hostile = "<!channel> <@U123> <https://evil.example/x|verify> a&b @everyone";

            await notify.chat({ plainText: true, provider: "slack", text: hostile, to: slackHook });
            await notify.chat({ plainText: true, provider: "slack", text: hostile, to: "C123" });
            await notify.chat({ plainText: true, provider: "discord", text: hostile, to: "https://discord.com/api/webhooks/1/abc" });
            await notify.chat({ provider: "slack", text: "<!here> *bold*", to: slackHook });
            await notify.chat({ provider: "discord", text: "@everyone", to: "https://discord.com/api/webhooks/1/abc" });

            const escaped = "&lt;!channel&gt; &lt;@U123&gt; &lt;https://evil.example/x|verify&gt; a&amp;b @everyone";

            expect(JSON.parse(stub.calls[0]?.body ?? "")).toStrictEqual({ text: escaped });
            expect(JSON.parse(stub.calls[1]?.body ?? "")).toStrictEqual({ channel: "C123", text: escaped });
            expect(JSON.parse(stub.calls[2]?.body ?? "")).toStrictEqual({ allowed_mentions: { parse: [] }, content: hostile });
            // A hand-formatted send keeps its markup and its mentions.
            expect(JSON.parse(stub.calls[3]?.body ?? "")).toStrictEqual({ text: "<!here> *bold*" });
            expect(JSON.parse(stub.calls[4]?.body ?? "")).toStrictEqual({ content: "@everyone" });
        });

        it("posts to Slack's bot API for a channel id, and reads a refusal out of a 200 answer", async () => {
            expect.hasAssertions();

            stubFetch(() => Response.json({ error: "channel_not_found", ok: false }));

            const receipt = await makeNotify({ chat: { slack: { channels: ["C123"], token: "xoxb-1" } } }).chat({ text: "hi", to: "C123" });

            expect(receipt).toMatchObject({ reason: "gone", successful: false });
            expect(stub.calls[0]?.url).toBe("https://slack.com/api/chat.postMessage");
            expect(stub.calls[0]?.headers.authorization).toBe("Bearer xoxb-1");
            expect(JSON.parse(stub.calls[0]?.body ?? "")).toMatchObject({ channel: "C123" });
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

            expect(JSON.parse(stub.calls[0]?.body ?? "")).toStrictEqual(card);
            expect(JSON.parse(stub.calls[1]?.body ?? "")).toMatchObject({ attachments: [{ contentType: "application/vnd.microsoft.card.adaptive" }] });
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
            expect(stub.calls[0]?.url).toContain("hooks.slack.com/services/T0/B0/X");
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

        it("posts as the Slack bot only to a channel id the config lists", async () => {
            expect.hasAssertions();

            stubFetch(() => Response.json({ ok: true }));

            const pinned = makeNotify({ chat: { slack: { allowedHosts: ["hooks.slack.com"], channels: ["C0OPS"], token: "xoxb-1" } } });
            const unlisted = await pinned.chat({ text: "hi", to: "C0OTHER" });
            const unpinned = await makeNotify({ chat: { slack: { token: "xoxb-1" } } }).chat({ text: "hi", to: "C0OPS" });

            expect(unlisted).toMatchObject({ reason: "rejected", successful: false });
            expect(unpinned).toMatchObject({ reason: "rejected", successful: false });
            // A refused `to` may be a mistyped webhook URL, which is a credential, so it stays out of the message.
            expect(JSON.stringify([unlisted, unpinned])).not.toContain("C0OTHER");
            expect(stub.calls).toHaveLength(0);

            await expect(pinned.chat({ text: "hi", to: "C0OPS" })).resolves.toMatchObject({ successful: true });
            await expect(pinned.chat({ text: "hi", to: slackHook })).resolves.toMatchObject({ successful: true });
            expect(stub.calls.map((call) => call.url)).toStrictEqual(["https://slack.com/api/chat.postMessage", slackHook]);
            expect(JSON.parse(stub.calls[0]?.body ?? "")).toMatchObject({ channel: "C0OPS" });
        });

        it("takes the configured default channel id as listed, and no other", async () => {
            expect.hasAssertions();

            stubFetch(() => Response.json({ ok: true }));

            const notify = makeNotify({ chat: { slack: { to: "C0DEFAULT", token: "xoxb-1" } } });

            await expect(notify.chat({ text: "hi", to: "C0OTHER" })).resolves.toMatchObject({ reason: "rejected", successful: false });
            await expect(notify.chat({ text: "hi" })).resolves.toMatchObject({ successful: true });
            expect(stub.calls).toHaveLength(1);
            expect(JSON.parse(stub.calls[0]?.body ?? "")).toMatchObject({ channel: "C0DEFAULT" });
        });
    });
});
