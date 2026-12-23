import { describe, expect, it } from "vitest";

import { defineNotify, isNotifyDefinition } from "../src/define-notify";

describe("defineNotify", () => {
    it("brands a valid config", () => {
        expect.hasAssertions();

        const definition = defineNotify({ webPush: { vapidPrivateKey: "d", vapidPublicKey: "p", vapidSubject: "mailto:a@b.c" } });

        expect(definition.isLunoraNotify).toBe(true);
        expect(isNotifyDefinition(definition)).toBe(true);
    });

    it("accepts factory forms for webPush/fcm", () => {
        expect.hasAssertions();

        const definition = defineNotify({
            fcm: () => {
                return { accessToken: "t", projectId: "p" };
            },
            webPush: () => undefined,
        });

        expect(isNotifyDefinition(definition)).toBe(true);
    });

    it("throws when no push channel is configured", () => {
        expect.hasAssertions();

        expect(() => defineNotify({})).toThrow(/at least one push channel/u);
    });

    it("throws when store is not a function", () => {
        expect.hasAssertions();

        // @ts-expect-error — invalid store type
        expect(() => defineNotify({ store: {}, webPush: { vapidPrivateKey: "d", vapidPublicKey: "p", vapidSubject: "s" } })).toThrow(
            /`store` must be a function/u,
        );
    });

    it("rejects a non-positive-integer broadcastPageSize / concurrency", () => {
        expect.hasAssertions();

        const webPush = { vapidPrivateKey: "d", vapidPublicKey: "p", vapidSubject: "s" };

        // `Math.max(1, NaN)` is NaN, which would page a broadcast zero rows
        // forever — reject where the app can see it instead.
        expect(() => defineNotify({ broadcastPageSize: Number.NaN, webPush })).toThrow(/`broadcastPageSize` must be a positive integer/u);
        expect(() => defineNotify({ broadcastPageSize: 0, webPush })).toThrow(/`broadcastPageSize` must be a positive integer/u);
        expect(() => defineNotify({ concurrency: -1, webPush })).toThrow(/`concurrency` must be a positive integer/u);
        expect(defineNotify({ broadcastPageSize: 500, concurrency: 4, webPush }).broadcastPageSize).toBe(500);
    });

    it("accepts config objects and factories for chat and webhook, and rejects other shapes", () => {
        expect.hasAssertions();

        const webPush = { vapidPrivateKey: "d", vapidPublicKey: "p", vapidSubject: "s" };

        expect(isNotifyDefinition(defineNotify({ chat: { slack: {} }, webhook: { allowedHosts: ["a.example.com"] }, webPush }))).toBe(true);
        expect(
            isNotifyDefinition(
                defineNotify({
                    chat: () => {
                        return { slack: {} };
                    },
                    webhook: () => {
                        return {};
                    },
                    webPush,
                }),
            ),
        ).toBe(true);

        // @ts-expect-error — a string is not a config
        expect(() => defineNotify({ chat: "slack", webPush })).toThrow(/`chat` must be a config object/u);
        // @ts-expect-error — an array is not a config
        expect(() => defineNotify({ webhook: [], webPush })).toThrow(/`webhook` must be a config object/u);
        // @ts-expect-error — allowedHosts must be strings
        expect(() => defineNotify({ webhook: { allowedHosts: "a.example.com" }, webPush })).toThrow(/`webhook.allowedHosts` must be an array/u);
        // @ts-expect-error — allowedHosts must be strings
        expect(() => defineNotify({ chat: { slack: {} }, webhook: { allowedHosts: [1] }, webPush })).toThrow(/`webhook.allowedHosts`/u);
        // @ts-expect-error — allowedHosts must be strings
        expect(() => defineNotify({ chat: { slack: { allowedHosts: "hooks.slack.com" } }, webPush })).toThrow(/`chat.slack.allowedHosts`/u);
        // @ts-expect-error — channels must be strings
        expect(() => defineNotify({ chat: { slack: { channels: "C123" } }, webPush })).toThrow(/`chat.slack.channels` must be an array/u);
        expect(isNotifyDefinition(defineNotify({ chat: { slack: { channels: ["C123"] } }, webPush }))).toBe(true);
    });

    it("rejects non-definition values in the brand guard", () => {
        expect.hasAssertions();

        expect(isNotifyDefinition(null)).toBe(false);
        expect(isNotifyDefinition({})).toBe(false);
        expect(isNotifyDefinition({ isLunoraNotify: false })).toBe(false);
    });
});
