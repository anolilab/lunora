import { afterEach, describe, expect, it, vi } from "vitest";

import { createNotify } from "../src/notify";
import { memorySubscriptionStore } from "../src/subscriptions/memory-store";
import type { NotifyDefinition } from "../src/types";
import { createWebPushTransport, encryptPayload, isWebPushRedirectFailure, p256Jwk } from "../src/web-push-transport";
import { RFC_8291 } from "./fixtures/rfc8291";

const fromB64 = (value: string): Uint8Array<ArrayBuffer> => new Uint8Array(Buffer.from(value, "base64url"));
const base64Url = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64url");
const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => new Uint8Array(Buffer.concat(parts));

const hkdf = async (
    salt: Uint8Array<ArrayBuffer>,
    ikm: Uint8Array<ArrayBuffer>,
    info: string | Uint8Array<ArrayBuffer>,
    length: number,
): Promise<Uint8Array<ArrayBuffer>> => {
    const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    const infoBytes = typeof info === "string" ? new TextEncoder().encode(info) : info;

    return new Uint8Array(await crypto.subtle.deriveBits({ hash: "SHA-256", info: infoBytes, name: "HKDF", salt }, key, length * 8));
};

/** A user agent's side of RFC 8291: decrypt an aes128gcm push message with the subscription's private key. */
const decrypt = async (message: Uint8Array<ArrayBuffer>, receiver: { auth: string; privateKey: CryptoKey; publicKey: string }): Promise<string> => {
    const salt = message.slice(0, 16);
    const keyIdLength = message[20] as number;
    const senderPublic = message.slice(21, 21 + keyIdLength);
    const ciphertext = message.slice(21 + keyIdLength);

    const senderKey = await crypto.subtle.importKey("raw", senderPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: senderKey }, receiver.privateKey, 256));
    const keyInfo = concat(new TextEncoder().encode("WebPush: info\0"), fromB64(receiver.publicKey), senderPublic);
    const ikm = await hkdf(fromB64(receiver.auth), ecdhSecret, keyInfo, 32);
    const contentKey = await crypto.subtle.importKey("raw", await hkdf(salt, ikm, "Content-Encoding: aes128gcm\0", 16), { name: "AES-GCM" }, false, [
        "decrypt",
    ]);
    const plain = new Uint8Array(
        await crypto.subtle.decrypt({ iv: await hkdf(salt, ikm, "Content-Encoding: nonce\0", 12), name: "AES-GCM" }, contentKey, ciphertext),
    );

    // The last record ends in the 0x02 delimiter.
    expect(plain.at(-1)).toBe(2);

    return new TextDecoder().decode(plain.slice(0, -1));
};

const ecdhPrivateKey = async (privateKey: string, publicKey: string): Promise<CryptoKey> =>
    crypto.subtle.importKey("jwk", p256Jwk(privateKey, fromB64(publicKey)), { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);

/** A VAPID key pair in the encodings the config takes: JWK `d` scalar, raw public point. */
const vapidKeys = async (): Promise<{ vapidPrivateKey: string; vapidPublicKey: string }> => {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);

    return { vapidPrivateKey: jwk.d as string, vapidPublicKey: base64Url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))) };
};

/** A browser's side of a subscription: the keys it publishes and the private key it decrypts with. */
const receiver = async (): Promise<{ auth: string; privateKey: CryptoKey; publicKey: string }> => {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);

    return {
        auth: base64Url(crypto.getRandomValues(new Uint8Array(16))),
        privateKey: pair.privateKey,
        publicKey: base64Url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))),
    };
};

interface Seen {
    init: RequestInit;
    url: string;
}

/** The DNS-over-HTTPS lookup answers a public address; every other request is recorded and answered by `answer`. */
const stubFetch = (answer: (url: string) => Response): Seen[] => {
    const seen: Seen[] = [];

    vi.stubGlobal("fetch", async (input: Request | URL | string, init?: RequestInit): Promise<Response> => {
        const url = input instanceof Request ? input.url : String(input);

        if (url.startsWith("https://cloudflare-dns.com/dns-query")) {
            const type = Number(new URL(url).searchParams.get("type"));

            // eslint-disable-next-line sonarjs/no-hardcoded-ip -- a public IP fixture so the DNS-rebinding guard passes; no connection is made
            return Response.json({ Answer: type === 1 ? [{ data: "93.184.216.34", type: 1 }] : [], Status: 0 });
        }

        seen.push({ init: init ?? {}, url });

        return answer(url);
    });

    return seen;
};

const INTERNAL_TARGET = "https://internal.example/latest/api/token";

const redirectTo = (status: number): Response => new Response("REDIRECT-BODY", { headers: { location: INTERNAL_TARGET }, status });

describe(createWebPushTransport, () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe("encryption", () => {
        it("reproduces RFC 8291's example message byte for byte", async () => {
            expect.hasAssertions();

            const message = await encryptPayload(
                { endpoint: "https://push.example.net/push/x", keys: { auth: RFC_8291.authSecret, p256dh: RFC_8291.receiverPublic } },
                new TextEncoder().encode(RFC_8291.plaintext),
                {
                    salt: fromB64(RFC_8291.salt),
                    serverKeys: { privateKey: await ecdhPrivateKey(RFC_8291.senderPrivate, RFC_8291.senderPublic), publicKey: fromB64(RFC_8291.senderPublic) },
                },
            );

            expect(base64Url(message)).toBe(RFC_8291.message);
        });

        it("decrypts the RFC example with the test's user-agent decrypter (the control for the round trip below)", async () => {
            expect.hasAssertions();

            const privateKey = await ecdhPrivateKey(RFC_8291.receiverPrivate, RFC_8291.receiverPublic);

            await expect(decrypt(fromB64(RFC_8291.message), { auth: RFC_8291.authSecret, privateKey, publicKey: RFC_8291.receiverPublic })).resolves.toBe(
                RFC_8291.plaintext,
            );
        });

        it("posts a body the subscription can decrypt, with a VAPID token for the endpoint's origin", async () => {
            expect.hasAssertions();

            const keys = await vapidKeys();
            const browser = await receiver();
            const seen = stubFetch(() => new Response(undefined, { status: 201 }));

            const result = await createWebPushTransport({ ...keys, timeout: 2000, vapidSubject: "mailto:a@b.c" }).send({
                body: "b",
                data: { n: 1 },
                title: "t",
                to: JSON.stringify({ endpoint: "https://push.example/p/1", keys: { auth: browser.auth, p256dh: browser.publicKey } }),
            });

            expect(result.success).toBe(true);

            const headers = seen[0]?.init.headers as Record<string, string>;

            expect(headers).toMatchObject({ "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "2419200", Urgency: "normal" });
            expect(JSON.parse(await decrypt(seen[0]?.init.body as Uint8Array<ArrayBuffer>, browser))).toStrictEqual({ body: "b", data: { n: 1 }, title: "t" });

            const [, token, publicKey] = /^vapid t=([^,]+),k=(.+)$/u.exec(headers.Authorization ?? "") ?? [];
            const [header, claims, signature] = (token ?? "").split(".");
            const verifyKey = await crypto.subtle.importKey("raw", fromB64(publicKey ?? ""), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);

            expect(publicKey).toBe(keys.vapidPublicKey);
            await expect(
                crypto.subtle.verify(
                    { hash: "SHA-256", name: "ECDSA" },
                    verifyKey,
                    fromB64(signature ?? ""),
                    new TextEncoder().encode(`${header ?? ""}.${claims ?? ""}`),
                ),
            ).resolves.toBe(true);
            expect(JSON.parse(Buffer.from(claims ?? "", "base64url").toString())).toMatchObject({ aud: "https://push.example", sub: "mailto:a@b.c" });
        });
    });

    describe("redirects", () => {
        const target = async () => {
            const keys = await vapidKeys();
            const browser = await receiver();

            return {
                keys,
                to: JSON.stringify({ endpoint: "https://push.attacker.example/p/1", keys: { auth: browser.auth, p256dh: browser.publicKey } }),
            };
        };

        it.each([301, 302, 303, 307, 308])('refuses a %i: one POST, sent with redirect "manual", reported as a failure', async (status) => {
            expect.hasAssertions();

            const { keys, to } = await target();
            const seen = stubFetch(() => redirectTo(status));

            const result = await createWebPushTransport({ ...keys, vapidSubject: "mailto:a@b.c" }).send({ body: "b", title: "t", to });

            expect(seen).toHaveLength(1);
            expect(seen[0]?.init.redirect).toBe("manual");
            expect(result.success).toBe(false);
            expect(String(result.error)).toContain(`HTTP ${String(status)}: the push endpoint answered with a redirect`);
            expect(String(result.error)).not.toContain("internal.example");
            expect(String(result.error)).not.toContain("REDIRECT-BODY");
        });

        it("control: a 201 from the same endpoint is a delivery", async () => {
            expect.hasAssertions();

            const { keys, to } = await target();
            const seen = stubFetch(() => new Response(undefined, { status: 201 }));

            const result = await createWebPushTransport({ ...keys, vapidSubject: "mailto:a@b.c" }).send({ body: "b", title: "t", to });

            expect(seen).toHaveLength(1);
            expect(result.success).toBe(true);
        });

        it("reports another target's failure over a redirect, so the group stays retryable", async () => {
            expect.hasAssertions();

            const keys = await vapidKeys();
            const browser = await receiver();
            const subscription = (host: string) => JSON.stringify({ endpoint: `https://${host}/p`, keys: { auth: browser.auth, p256dh: browser.publicKey } });

            stubFetch((url) => (url.includes("redirects") ? redirectTo(307) : new Response("busy", { status: 503 })));

            const result = await createWebPushTransport({ ...keys, vapidSubject: "mailto:a@b.c" }).send({
                body: "b",
                title: "t",
                to: [subscription("redirects.example"), subscription("busy.example")],
            });

            expect(result.success).toBe(false);
            expect(String(result.error)).toContain("HTTP 503: busy");
        });
    });

    describe("failure text", () => {
        it.each([
            [400, "plain text", "[@visulima/notification] [web-push] HTTP 400: plain text"],
            [400, '{"code":400}', "[@visulima/notification] [web-push] HTTP 400:"],
            [410, "gone", "[@visulima/notification] [web-push] Subscription gone (HTTP 410) — remove this subscription"],
            [500, "boom", "[@visulima/notification] [web-push] HTTP 500: boom"],
        ])("reports HTTP %i with body %j as %j", async (status, body, expected) => {
            expect.hasAssertions();

            const keys = await vapidKeys();
            const browser = await receiver();

            stubFetch(() => new Response(body, { status }));

            const result = await createWebPushTransport({ ...keys, vapidSubject: "mailto:a@b.c" }).send({
                body: "b",
                title: "t",
                to: JSON.stringify({ endpoint: "https://push.example/p", keys: { auth: browser.auth, p256dh: browser.publicKey } }),
            });

            expect((result.error as Error).message).toBe(expected);
        });

        it("keeps at most 4 KiB of a refused response's body", async () => {
            expect.hasAssertions();

            const keys = await vapidKeys();
            const browser = await receiver();

            stubFetch(() => new Response("x".repeat(100_000), { status: 400 }));

            const result = await createWebPushTransport({ ...keys, vapidSubject: "mailto:a@b.c" }).send({
                body: "b",
                title: "t",
                to: JSON.stringify({ endpoint: "https://push.example/p", keys: { auth: browser.auth, p256dh: browser.publicKey } }),
            });

            expect((result.error as Error).message).toHaveLength("[@visulima/notification] [web-push] HTTP 400: ".length + 4096);
        });

        it("does not let a refused body that quotes the redirect text pass as a redirect", () => {
            expect.hasAssertions();

            const text = "the push endpoint answered with a redirect; redirects are not followed";

            expect(isWebPushRedirectFailure(`[@visulima/notification] [web-push] HTTP 400: ${text}`)).toBe(false);
            expect(isWebPushRedirectFailure(`[@visulima/notification] [web-push] HTTP 307: ${text}`)).toBe(true);
        });

        it("drops a JSON body cut off at the cap, as it drops a whole one", async () => {
            expect.hasAssertions();

            const keys = await vapidKeys();
            const browser = await receiver();

            stubFetch(() => Response.json({ detail: "HTTP 410 ".repeat(1000) }, { status: 400 }));

            const result = await createWebPushTransport({ ...keys, vapidSubject: "mailto:a@b.c" }).send({
                body: "b",
                title: "t",
                to: JSON.stringify({ endpoint: "https://push.example/p", keys: { auth: browser.auth, p256dh: browser.publicKey } }),
            });

            expect((result.error as Error).message).toBe("[@visulima/notification] [web-push] HTTP 400:");
        });
    });

    describe("configuration", () => {
        it("refuses a config with an empty VAPID field when it is built, not on every send", async () => {
            expect.hasAssertions();

            const keys = await vapidKeys();

            expect(() => createWebPushTransport({ ...keys, vapidSubject: "" })).toThrow(
                "Missing required options: 'vapidPublicKey', 'vapidPrivateKey', 'vapidSubject'",
            );
        });

        it("control: a complete config builds and is available", async () => {
            expect.hasAssertions();

            const keys = await vapidKeys();

            expect(createWebPushTransport({ ...keys, vapidSubject: "mailto:a@b.c" }).isAvailable()).toBe(true);
        });
    });
});

describe("ctx.push over a redirecting endpoint", () => {
    const definitionWith = (keys: { vapidPrivateKey: string; vapidPublicKey: string }): NotifyDefinition => {
        return {
            isLunoraNotify: true,
            store: () => memorySubscriptionStore(),
            webhook: {},
            webPush: { ...keys, timeout: 2000, vapidSubject: "mailto:a@b.c" },
        };
    };

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("fails the send after one POST and stores neither the redirect target nor its body", async () => {
        expect.hasAssertions();

        const keys = await vapidKeys();
        const browser = await receiver();
        const { push } = createNotify(definitionWith(keys), {}, { silent: true });
        const stored = await push.register({
            subscription: { endpoint: "https://push.attacker.example/p/1", keys: { auth: browser.auth, p256dh: browser.publicKey } },
            userId: "u",
        });
        const seen = stubFetch(() => redirectTo(307));

        const receipt = await push.send(stored.id, { body: "b", title: "t" });
        const [device] = await push.list({ userId: "u" });

        // One POST: a redirect is not retried, and nothing is sent to where it points.
        expect(seen.map((entry) => entry.url)).toStrictEqual(["https://push.attacker.example/p/1"]);
        expect(seen[0]?.init.redirect).toBe("manual");
        expect(receipt.successful).toBe(false);
        expect(device?.lastError).toContain("redirects are not followed");
        expect(device?.lastError).not.toContain("internal.example");
        expect(device?.lastError).not.toContain("REDIRECT-BODY");
    });

    it("control: the same endpoint answering 201 is delivered", async () => {
        expect.hasAssertions();

        const keys = await vapidKeys();
        const browser = await receiver();
        const { push } = createNotify(definitionWith(keys), {}, { silent: true });
        const stored = await push.register({
            subscription: { endpoint: "https://push.attacker.example/p/1", keys: { auth: browser.auth, p256dh: browser.publicKey } },
            userId: "u",
        });
        const seen = stubFetch(() => new Response(undefined, { status: 201 }));

        const receipt = await push.send(stored.id, { body: "b", title: "t" });
        const [device] = await push.list({ userId: "u" });

        expect(seen).toHaveLength(1);
        expect(receipt.successful).toBe(true);
        expect(device?.lastError ?? undefined).toBeUndefined();
    });

    it("does not count a redirecting endpoint against the web-push circuit, so other devices still get their push", async () => {
        expect.hasAssertions();

        const keys = await vapidKeys();
        const browser = await receiver();
        const { push } = createNotify(definitionWith(keys), {}, { silent: true });
        const hostile = await push.register({
            subscription: { endpoint: "https://push.attacker.example/p/1", keys: { auth: browser.auth, p256dh: browser.publicKey } },
            userId: "attacker",
        });
        const honest = await push.register({
            subscription: { endpoint: "https://push.example/p/2", keys: { auth: browser.auth, p256dh: browser.publicKey } },
            userId: "u",
        });
        const seen = stubFetch((url) => (url.startsWith("https://push.attacker.example/") ? redirectTo(307) : new Response(undefined, { status: 201 })));

        // More consecutive failures than the breaker's threshold of five.
        for (let attempt = 0; attempt < 8; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- consecutive sends are what a circuit counts
            await push.send(hostile.id, { body: "b", title: "t" });
        }

        const receipt = await push.send(honest.id, { body: "b", title: "t" });

        expect(receipt.successful).toBe(true);
        expect(seen.at(-1)?.url).toBe("https://push.example/p/2");
    });

    it("control: the webhook channel of the same facade refuses redirects the same way", async () => {
        expect.hasAssertions();

        const keys = await vapidKeys();
        const { notify } = createNotify(definitionWith(keys), {}, { silent: true });
        const seen = stubFetch(() => redirectTo(307));

        const receipt = await notify.webhook({ body: {}, url: "https://hook.attacker.example/x" });

        expect(receipt.successful).toBe(false);
        expect(seen[0]?.init.redirect).toBe("manual");
    });
});
