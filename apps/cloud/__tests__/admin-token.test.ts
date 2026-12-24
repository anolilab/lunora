import { describe, expect, it } from "vitest";

import { ADMIN_TOKEN_CIPHER_VERSION, resolveAdminToken, sealAdminToken, storedAdminTokenOf } from "../src/deploy/admin-token";
import { encryptSecret } from "../src/secrets/crypto";

// 32-byte (64 hex char) AES-256 key.
const KEY = "0".repeat(64);
const OTHER_KEY = "a".repeat(64);
const OWNER = { deploymentId: "dep_1", organizationId: "org_1" };

describe("admin token at-rest sealing", () => {
    it("seals to ciphertext + IV when a master key is present (never plaintext)", async () => {
        const sealed = await sealAdminToken("adm_secret", OWNER, KEY);

        expect(sealed.adminToken).toBeUndefined();
        expect(sealed.adminTokenCiphertext).toBeTypeOf("string");
        expect(sealed.adminTokenIv).toBeTypeOf("string");
        expect(sealed.adminTokenCipherVersion).toBe(ADMIN_TOKEN_CIPHER_VERSION);
        // The plaintext must not appear anywhere in the stored form.
        expect(JSON.stringify(sealed)).not.toContain("adm_secret");
    });

    it("round-trips: a sealed token decrypts back to the original on its own row", async () => {
        const sealed = await sealAdminToken("adm_secret", OWNER, KEY);

        await expect(resolveAdminToken({ ...sealed, ...OWNER }, KEY)).resolves.toBe("adm_secret");
    });

    it("opens nothing when the ciphertext is moved to another deployment", async () => {
        const sealed = await sealAdminToken("adm_secret", OWNER, KEY);

        await expect(resolveAdminToken({ ...sealed, ...OWNER, deploymentId: "dep_2" }, KEY)).resolves.toBeUndefined();
    });

    it("opens nothing when the ciphertext is moved to another organization's deployment", async () => {
        const sealed = await sealAdminToken("adm_secret", OWNER, KEY);

        await expect(resolveAdminToken({ ...sealed, ...OWNER, organizationId: "org_2" }, KEY)).resolves.toBeUndefined();
    });

    it("opens nothing for another kind of secret sealed under the same key and stamped as bound", async () => {
        const other = await encryptSecret(KEY, "cloudflare-api-token");

        await expect(
            resolveAdminToken(
                { ...OWNER, adminTokenCiphertext: other.ciphertext, adminTokenCipherVersion: ADMIN_TOKEN_CIPHER_VERSION, adminTokenIv: other.iv },
                KEY,
            ),
        ).resolves.toBeUndefined();
    });

    it("still opens a token sealed before the binding, on a row with no cipher version", async () => {
        const legacy = await encryptSecret(KEY, "adm_secret");

        await expect(resolveAdminToken({ adminTokenCiphertext: legacy.ciphertext, adminTokenIv: legacy.iv, ...OWNER }, KEY)).resolves.toBe("adm_secret");
    });

    it("uses a fresh IV per seal (same token seals to different ciphertext)", async () => {
        const a = await sealAdminToken("adm_secret", OWNER, KEY);
        const b = await sealAdminToken("adm_secret", OWNER, KEY);

        expect(a.adminTokenCiphertext).not.toBe(b.adminTokenCiphertext);
        expect(a.adminTokenIv).not.toBe(b.adminTokenIv);
    });

    it("falls back to plaintext storage when no master key is configured (dev)", async () => {
        const sealed = await sealAdminToken("adm_secret", OWNER);

        expect(sealed).toStrictEqual({ adminToken: "adm_secret" });
        await expect(resolveAdminToken({ ...sealed, ...OWNER })).resolves.toBe("adm_secret");
    });

    it("returns undefined for a sealed token when the key is missing (never leaks ciphertext)", async () => {
        const sealed = await sealAdminToken("adm_secret", OWNER, KEY);

        // No key configured at all — the omitted argument IS the case under test.
        await expect(resolveAdminToken({ ...sealed, ...OWNER })).resolves.toBeUndefined();
    });

    it("opens nothing under the wrong key", async () => {
        const sealed = await sealAdminToken("adm_secret", OWNER, KEY);

        await expect(resolveAdminToken({ ...sealed, ...OWNER }, OTHER_KEY)).resolves.toBeUndefined();
    });

    it("still throws for a malformed master key, which is a misconfiguration and not a bad row", async () => {
        const sealed = await sealAdminToken("adm_secret", OWNER, KEY);

        await expect(resolveAdminToken({ ...sealed, ...OWNER }, "zz")).rejects.toThrow("SECRET_ENCRYPTION_KEY");
    });

    it("resolves nothing for an empty row", async () => {
        await expect(resolveAdminToken({ ...OWNER }, KEY)).resolves.toBeUndefined();
    });
});

describe(storedAdminTokenOf, () => {
    it("keeps the cipher version with the ciphertext and takes the owner from the row, so a bound token stays readable", async () => {
        const sealed = await sealAdminToken("adm_secret", OWNER, KEY);
        const row = { ...sealed, _id: OWNER.deploymentId, organizationId: OWNER.organizationId, url: "https://x.example" };
        const projected = storedAdminTokenOf(row);

        expect(projected).toStrictEqual({ ...sealed, ...OWNER });
        await expect(resolveAdminToken(projected, KEY)).resolves.toBe("adm_secret");
    });

    it("drops SQL NULL columns", () => {
        expect(
            storedAdminTokenOf({
                _id: "dep_1",
                adminToken: null,
                adminTokenCiphertext: null,
                adminTokenCipherVersion: null,
                adminTokenIv: null,
                organizationId: "org_1",
            }),
        ).toStrictEqual(OWNER);
    });
});
