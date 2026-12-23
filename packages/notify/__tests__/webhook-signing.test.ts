import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { verifyWebhookSignature } from "../src/webhook";
import type { Call } from "./helpers";
import { FetchStub, makeNotify } from "./helpers";

describe("chat and webhook destinations", () => {
    const stub = new FetchStub();
    const { stubFetch } = stub;

    beforeEach(() => {
        stub.reset();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe("webhook signing", () => {
        const secret = "whsec_test";

        it("signs the exact bytes it sends, in the documented format", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: {} }).webhook({ body: { a: 1 }, secret, url: "https://sign.example.com/x" });

            const header = stub.calls[0]?.headers["x-lunora-signature"] ?? "";
            const [timestamp, signature] = header.split(",").map((part) => part.slice(part.indexOf("=") + 1));

            expect(header).toMatch(/^t=\d+,v1=[\da-f]{64}$/u);
            expect(signature).toBe(
                // eslint-disable-next-line sonarjs/hardcoded-secret-signatures -- `secret` is a fixture, and HMAC is the reference the signature is checked against
                createHmac("sha256", secret)
                    .update(`${String(timestamp)}.${String(stub.calls[0]?.body)}`)
                    .digest("hex"),
            );
        });

        // The literal wire output, so a refactor of how the headers are assembled cannot change a byte a receiver reads.
        it("sends exactly these headers and body for a signed send with mixed-case custom headers", async () => {
            expect.hasAssertions();

            vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
            stubFetch();

            await makeNotify({
                webhook: {
                    headers: { "Content-Type": "application/x-config", "X-Config": "c", "X-Lunora-Signature": "forged" },
                    url: "https://sign.example.com/default",
                },
            }).webhook({
                body: { a: 1 },
                headers: { "X-Send": "s", "x-config": "overridden" },
                secret,
                url: "https://sign.example.com/x",
            });

            expect(stub.calls[0]?.body).toBe('{"a":1}');
            expect(stub.calls[0]?.headers).toStrictEqual({
                "content-type": "application/x-config",
                "x-config": "overridden",
                "x-lunora-signature": "t=1800000000,v1=7de5e6bbc99c65ef0ddccacd4308ba03a5a12eb8859a0db070c5ca731c4fdc19",
                "x-send": "s",
            });
        });

        it("does not sign a send without a secret", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: {} }).webhook({ body: {}, url: "https://sign.example.com/x" });

            expect(Object.keys(stub.calls[0]?.headers ?? {}).filter((name) => name.endsWith("-signature"))).toStrictEqual([]);
        });

        it("names the header from the prefix, or from a whole header name", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: { signature: { prefix: "acme" } } }).webhook({ body: {}, secret, url: "https://sign.example.com/x" });
            await makeNotify({ webhook: { signature: { header: "x-hub-signature" } } }).webhook({ body: {}, secret, url: "https://sign.example.com/x" });

            expect(stub.calls[0]?.headers).toHaveProperty("x-acme-signature");
            expect(stub.calls[1]?.headers).toHaveProperty("x-hub-signature");
        });

        it("verifies what was sent, and refuses a wrong secret, a changed body and a replay", async () => {
            expect.hasAssertions();

            stubFetch();

            await makeNotify({ webhook: {} }).webhook({ body: { a: 1 }, secret, url: "https://sign.example.com/x" });

            const { body } = stub.calls[0] as Call;
            const header = stub.calls[0]?.headers["x-lunora-signature"];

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
