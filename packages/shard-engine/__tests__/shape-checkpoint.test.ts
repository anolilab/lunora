import { describe, expect, it } from "vitest";

import { deriveShapeCheckpointKey, hmacSha256, signShapeCheckpoint, verifyShapeCheckpoint } from "../../../shared/shape-checkpoint";

const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

describe("hmacSha256", () => {
    // RFC 4231 test vectors: the HMAC is written out over the synchronous digest, so it is pinned against the standard.
    it.each([
        {
            expected: "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7",
            key: new Uint8Array(20).fill(0x0b),
            label: "case 1",
            message: bytesOf("Hi There"),
        },
        {
            expected: "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
            key: bytesOf("Jefe"),
            label: "case 2",
            message: bytesOf("what do ya want for nothing?"),
        },
        {
            expected: "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54",
            key: new Uint8Array(131).fill(0xaa),
            label: "case 6 (a key longer than the block)",
            message: bytesOf("Test Using Larger Than Block-Size Key - Hash Key First"),
        },
    ])("matches $label", ({ expected, key, message }) => {
        expect.assertions(1);

        expect(hex(hmacSha256(key, message))).toBe(expected);
    });
});

describe("shape checkpoint signature", () => {
    const key = deriveShapeCheckpointKey("deployment-secret");
    const claim = { claims: "fp-alice", cursor: 12, epoch: "e1", scope: "scope-a" };

    it("cONTROL: verifies for the claim it was signed for", () => {
        expect.assertions(1);

        expect(verifyShapeCheckpoint(key, signShapeCheckpoint(key, claim), claim)).toBe(true);
    });

    it.each([
        { label: "another subscriber", other: { ...claim, claims: "fp-bob" } },
        { label: "another shape", other: { ...claim, scope: "scope-b" } },
        { label: "another cursor", other: { ...claim, cursor: 11 } },
        { label: "another epoch", other: { ...claim, epoch: "e2" } },
    ])("does not verify for $label", ({ other }) => {
        expect.assertions(1);

        expect(verifyShapeCheckpoint(key, signShapeCheckpoint(key, claim), other)).toBe(false);
    });

    it("does not verify under another secret, nor a missing, empty or non-string signature", () => {
        expect.assertions(4);

        const signature = signShapeCheckpoint(key, claim);

        expect(verifyShapeCheckpoint(deriveShapeCheckpointKey("other-secret"), signature, claim)).toBe(false);
        expect(verifyShapeCheckpoint(key, undefined, claim)).toBe(false);
        expect(verifyShapeCheckpoint(key, "", claim)).toBe(false);
        expect(verifyShapeCheckpoint(key, 12, claim)).toBe(false);
    });

    it("cannot be confused across field boundaries", () => {
        expect.assertions(1);

        // `["a", "bc"]` and `["ab", "c"]` must not sign alike.
        expect(signShapeCheckpoint(key, { ...claim, claims: "a", scope: "bc" })).not.toBe(signShapeCheckpoint(key, { ...claim, claims: "ab", scope: "c" }));
    });
});
