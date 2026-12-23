/**
 * The web-push transport on workerd. The Node suites cannot say whether workerd's Web Crypto
 * (HKDF, ECDH over an imported JWK, AES-GCM) produces the same aes128gcm message, or whether
 * workerd's `Request` keeps `redirect: "manual"` instead of rejecting or rewriting it.
 */
import { describe, expect, it } from "vitest";

import { fromBase64Url, toBase64Url } from "../../../../shared/base64";
import { createWebPushTransport, encryptPayload, p256Jwk } from "../../src/web-push-transport";
import { RFC_8291 } from "../fixtures/rfc8291";

const bytes = (value: string): Uint8Array<ArrayBuffer> => fromBase64Url(value) as Uint8Array<ArrayBuffer>;

const vapidKeys = async (): Promise<{ vapidPrivateKey: string; vapidPublicKey: string }> => {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);

    return {
        vapidPrivateKey: jwk.d as string,
        vapidPublicKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))),
    };
};

describe("web-push transport (workerd)", () => {
    it("reproduces RFC 8291's example message on workerd's Web Crypto", async () => {
        expect.hasAssertions();

        const senderKey = await crypto.subtle.importKey(
            "jwk",
            p256Jwk(RFC_8291.senderPrivate, bytes(RFC_8291.senderPublic)),
            { name: "ECDH", namedCurve: "P-256" },
            false,
            ["deriveBits"],
        );
        const message = await encryptPayload(
            { endpoint: "https://push.example.net/push/x", keys: { auth: RFC_8291.authSecret, p256dh: RFC_8291.receiverPublic } },
            new TextEncoder().encode(RFC_8291.plaintext),
            { salt: bytes(RFC_8291.salt), serverKeys: { privateKey: senderKey, publicKey: bytes(RFC_8291.senderPublic) } },
        );

        expect(toBase64Url(message)).toBe(RFC_8291.message);
    });

    it('sends a request workerd keeps as redirect "manual", and refuses the 307 it gets back', async () => {
        expect.hasAssertions();

        const keys = await vapidKeys();
        const requests: Request[] = [];
        const transport = createWebPushTransport(
            { ...keys, vapidSubject: "mailto:a@b.c" },
            {
                fetch: async (input, init) => {
                    // workerd's own Request: an init it does not support throws here rather than in production.
                    requests.push(new Request(input, init));

                    return new Response(undefined, { headers: { location: "https://elsewhere.example/" }, status: 307 });
                },
            },
        );

        const result = await transport.send({
            body: "b",
            title: "t",
            to: JSON.stringify({ endpoint: "https://push.example/p", keys: { auth: RFC_8291.authSecret, p256dh: RFC_8291.receiverPublic } }),
        });

        expect(requests).toHaveLength(1);
        expect(requests[0]?.redirect).toBe("manual");
        expect(result.success).toBe(false);
        expect(String(result.error)).toContain("HTTP 307: the push endpoint answered with a redirect");
    });
});
