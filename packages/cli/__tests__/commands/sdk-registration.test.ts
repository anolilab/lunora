import { describe, expect, it, vi } from "vitest";

const generators = vi.hoisted(() => {
    return { evaluated: false };
});

// The factory runs when something evaluates the generator module, so `evaluated` records a load
// even when nothing calls into it.
vi.mock(import("@lunora/codegen/sdk"), () => {
    generators.evaluated = true;

    return { SDK_LANGUAGES: [] };
});

const { sdkCommand } = await import("../../src/commands/sdk/index");

describe("lunora sdk registration", () => {
    // Registration runs on every invocation, `--help` included; the eight generators are only
    // needed once `sdk generate` runs.
    it("lists the languages without loading the sdk generators", () => {
        expect.assertions(2);

        const lang = sdkCommand.options?.find((option) => option.name === "lang");

        expect(generators.evaluated).toBe(false);
        expect(lang?.description).toBe("Target language: dart | go | java | kotlin | python | ruby | rust | swift");
    });
});
