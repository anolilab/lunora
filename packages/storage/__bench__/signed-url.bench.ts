import { beforeAll, describe, test } from "vitest";

import { fromBase64Url } from "../../../shared/base64";
import { buildSignedUrl, verifySignedUrl } from "../src/signed-url";

/**
 * `verifySignedUrl` sits on the serve-signed-URL hot path: a Worker fronting R2
 * runs it on every GET/PUT before streaming a body. The signing secret is
 * effectively constant per process, so the optimization memoizes the imported
 * (non-extractable) HMAC `CryptoKey` by secret value, removing one
 * `crypto.subtle.importKey` per request.
 *
 * This bench contrasts the cached verify path (the shipped implementation,
 * which reuses a process-resident key) against an uncached baseline that
 * imports the key on every call — the pre-optimization behavior — so the win is
 * demonstrable. `crypto.subtle` is the Web Crypto API exposed by node:crypto in
 * modern Node, so this runs in plain Node with no workerd.
 */

const SECRET = "bench-signing-secret";
const textEncoder = new TextEncoder();

const importUncached = async (secret: string): Promise<CryptoKey> =>
    crypto.subtle.importKey("raw", textEncoder.encode(secret), { hash: "SHA-256", name: "HMAC" }, false, ["sign", "verify"]);

// Reproduce verify's canonicalize inline for the uncached baseline so the only
// difference vs the cached path is the key import. The decode itself comes from
// `shared/base64` — the same function verify uses, so the bench cannot drift
// from it (an earlier inline copy outlived the implementation it mirrored).

// Async state the benches close over — seeded in beforeAll (see below).
let signedUrl: string;
let canonical: string;
let sigBytes: Uint8Array;

// Mint the URL + derive verify inputs in a file-level beforeAll. CodSpeed's instrumented runner does not pick up
// module-top-level await state, and vitest's own bench runner skips hooks registered inside a `describe` (its
// `runBenchmarkSuite` recurses into sub-suites without running their hooks), which left both arms with an undefined
// URL. A file-level hook runs under both.
beforeAll(async () => {
    // Pre-mint a valid URL once so both benches measure only the verify cost.
    signedUrl = await buildSignedUrl({
        baseUrl: "https://cdn.test",
        bucketName: "default",
        expiresInSeconds: 7 * 24 * 60 * 60,
        key: "uploads/x.png",
        secret: SECRET,
    });

    const url = new URL(signedUrl);
    const exp = Number(url.searchParams.get("exp"));
    const method = url.searchParams.get("method") ?? "GET";
    const sig = url.searchParams.get("sig") ?? "";
    const bucket = url.searchParams.get("bucket") ?? "";

    canonical = `${method}\n${url.host.toLowerCase()}\n${bucket}\nuploads/x.png\n${String(exp)}`;
    sigBytes = fromBase64Url(sig);
});

describe("verifySignedUrl", () => {
    test("cached key import (shipped)", async ({ bench }) => {
        await bench("cached key import (shipped)", async () => {
            await verifySignedUrl(signedUrl, SECRET);
        }).run();
    });

    test("uncached key import (baseline)", async ({ bench }) => {
        await bench("uncached key import (baseline)", async () => {
            const key = await importUncached(SECRET);

            await crypto.subtle.verify("HMAC", key, sigBytes as unknown as BufferSource, textEncoder.encode(canonical));
        }).run();
    });
});
