import { LunoraError } from "@lunora/errors";
import { describe, expect, it } from "vitest";

import type { TombstonePort } from "../src/tombstones";
import { subjectsToReerase, tombstoneKeyOf } from "../src/tombstones";

const HEX_DIGEST = /^[0-9a-f]{64}$/u;
const SECRET = "test-tombstone-secret";
/** HMAC-SHA256 of "u1" under {@link SECRET}, computed outside the package (openssl dgst -sha256 -hmac). */
const U1_KEY = "d8f17398947ab20004ba0182ca0911462a689032f31fd433d45d48bfc76d363e"; // secret-scanner:allow -- HMAC test vector, not a real key

const memoryTombstones = (): TombstonePort & { stored: Map<string, Date> } => {
    const stored = new Map<string, Date>();

    return {
        add: async (key, erasedAt) => {
            stored.set(key, erasedAt);
        },
        erasedAt: async (key) => stored.get(key),
        list: async () => new Map(stored),
        stored,
    };
};

describe(tombstoneKeyOf, () => {
    it("is the HMAC-SHA256 of the id under the secret, as lowercase hex", () => {
        const key = tombstoneKeyOf("u1", SECRET);

        expect(key).toMatch(HEX_DIGEST);
        expect(key).toBe(U1_KEY);
        expect(key).not.toContain("u1");
    });

    it("gives a different key under a different secret", () => {
        expect(tombstoneKeyOf("u1", SECRET)).not.toBe(tombstoneKeyOf("u1", "another-secret"));
    });
});

describe(subjectsToReerase, () => {
    it("returns only the restored subjects that were erased at or after the backup", async () => {
        const tombstones = memoryTombstones();
        const backupTakenAt = new Date("2026-10-11T00:00:00.000Z");

        await tombstones.add(tombstoneKeyOf("u2", SECRET), new Date("2026-10-12T00:00:00.000Z"));
        await tombstones.add(tombstoneKeyOf("u3", SECRET), backupTakenAt);

        await expect(subjectsToReerase(["u1", "u2", "u2", "u3"], tombstones, SECRET, backupTakenAt)).resolves.toStrictEqual(["u2", "u3"]);
    });

    it("leaves a subject erased before the backup was taken, whose restored rows are from after the erasure", async () => {
        const tombstones = memoryTombstones();

        await tombstones.add(tombstoneKeyOf("u1", SECRET), new Date("2026-10-10T00:00:00.000Z"));

        await expect(subjectsToReerase(["u1"], tombstones, SECRET, new Date("2026-10-11T00:00:00.000Z"))).resolves.toStrictEqual([]);
    });

    it("returns nothing when no restored subject was erased", async () => {
        await expect(subjectsToReerase(["u1"], memoryTombstones(), SECRET, new Date("2026-10-11T00:00:00.000Z"))).resolves.toStrictEqual([]);
    });
});

describe("tombstoneKeyOf on an empty id", () => {
    it("refuses an empty subject id rather than keying every empty id alike", () => {
        expect(() => tombstoneKeyOf("  ", SECRET)).toThrow(LunoraError);
    });
});
