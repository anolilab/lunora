import { describe, expect, it, vi } from "vitest";

import { createStudioI18n } from "../../src/i18n/i18n-context";

const compiles = vi.hoisted(() => new Map<string, number>());

vi.mock(import("@lingui/message-utils/compileMessage"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        compileMessage: (message: string) => {
            compiles.set(message, (compiles.get(message) ?? 0) + 1);

            return actual.compileMessage(message);
        },
    };
});

describe("studio i18n", () => {
    it("keeps a string it still renders compiled once the cache is full", () => {
        // Clearing the whole cache at its cap sent every string on screen back through the compiler, over and
        // over in a long session.
        expect.assertions(1);

        const instance = createStudioI18n();

        for (let index = 0; index < 10_001; index += 1) {
            instance._("Data");
            instance._(`cache filler ${String(index)}`);
        }

        expect(compiles.get("Data")).toBe(1);
    });
});
