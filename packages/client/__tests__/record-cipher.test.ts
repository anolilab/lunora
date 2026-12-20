import { describe, expect, it } from "vitest";

import type { SealScope } from "../src/record-cipher";
import { openText, sealText } from "../src/record-cipher";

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
