import { describe, expect, it, vi } from "vitest";

import type { SealScope } from "../src/record-cipher";
import { createRecordOpener, openText, sealText } from "../src/record-cipher";

const SCOPES: SealScope[] = ["mutation", "outbox", "query"];

const generateKey = async (): Promise<CryptoKey> => crypto.subtle.generateKey({ length: 256, name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

describe("a sealed record's store", () => {
    it.each(SCOPES)("opens under the store it was sealed for (%s)", async (scope) => {
        expect.assertions(1);

        const key = await generateKey();
        const envelope = await sealText(key, "secret", scope, "row-1", "v1");

        await expect(openText(key, envelope, scope, "row-1", "v1")).resolves.toBe("secret");
    });

    it.each(SCOPES.flatMap((sealed) => SCOPES.filter((other) => other !== sealed).map((other): [SealScope, SealScope] => [sealed, other])))(
        "does not open a record sealed for %s under %s, though key, storage key and version all match",
        async (sealed, other) => {
            expect.assertions(1);

            const key = await generateKey();
            const envelope = await sealText(key, "secret", sealed, "row-1", "v1");

            await expect(openText(key, envelope, other, "row-1", "v1")).rejects.toBeInstanceOf(Error);
        },
    );
});

describe("a record opener", () => {
    it("asks for the key once for every record it opens, and opens each under its own store and key", async () => {
        expect.assertions(3);

        const key = await generateKey();
        const getKey = vi.fn<() => Promise<CryptoKey>>(async () => key);
        const open = createRecordOpener({ getKey });
        const first = await sealText(key, "one", "mutation", "row-1", "v1");
        const second = await sealText(key, "two", "mutation", "row-2", undefined);

        await expect(Promise.all([open(first, "mutation", "row-1", "v1"), open(second, "mutation", "row-2", undefined)])).resolves.toStrictEqual([
            "one",
            "two",
        ]);
        await expect(open(first, "mutation", "row-2", "v1")).rejects.toBeInstanceOf(Error);
        expect(getKey).toHaveBeenCalledTimes(1);
    });

    it("refuses a record that is not an envelope without asking for the key", async () => {
        expect.assertions(2);

        const getKey = vi.fn<() => Promise<CryptoKey>>(async () => generateKey());
        const open = createRecordOpener({ getKey });

        await expect(open({ title: "plain" }, "query", "row-1", undefined)).rejects.toBeInstanceOf(Error);
        expect(getKey).not.toHaveBeenCalled();
    });

    it("shares a rejected key with the records that follow, so a locked keystore is asked once", async () => {
        expect.assertions(3);

        const key = await generateKey();
        const envelope = await sealText(key, "secret", "outbox", "tx:1", undefined);
        const getKey = vi.fn<() => Promise<CryptoKey>>(async () => {
            throw new Error("keystore locked");
        });
        const open = createRecordOpener({ getKey });

        await expect(open(envelope, "outbox", "tx:1", undefined)).rejects.toThrow("keystore locked");
        await expect(open(envelope, "outbox", "tx:2", undefined)).rejects.toThrow("keystore locked");
        expect(getKey).toHaveBeenCalledTimes(1);
    });
});
