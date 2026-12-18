import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LunoraError, LunoraErrorOptions } from "../src/base";

// The warned-codes set is module state, so each test loads a fresh copy of the module (see `resetModules`).
const create = async (code: string, message?: string, options?: LunoraErrorOptions): Promise<LunoraError> => {
    const base = await import("../src/base");

    return new base.LunoraError(code, message, options);
};

describe("lunoraError unknown code warning", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        vi.resetModules();
        vi.stubEnv("NODE_ENV", "test");
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        warn.mockRestore();
    });

    it("warns once for a code outside the catalogue that has no status", async () => {
        expect.assertions(3);

        const first = await create("PLAN_LIMIT", "the plan allows 1 site");

        await create("PLAN_LIMIT", "again");

        expect(first.status).toBe(500);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0]?.[0]).toContain("PLAN_LIMIT");
    });

    it("does not put the message in the warning", async () => {
        expect.assertions(1);

        await create("PLAN_LIMIT", "secret detail");

        expect(warn.mock.calls[0]?.[0]).not.toContain("secret detail");
    });

    it("warns again for a different code", async () => {
        expect.assertions(1);

        await create("PLAN_LIMIT");
        await create("SEAT_LIMIT");

        expect(warn).toHaveBeenCalledTimes(2);
    });

    it("stays silent for a catalogue code", async () => {
        expect.assertions(1);

        await create("NOT_FOUND");

        expect(warn).not.toHaveBeenCalled();
    });

    it("stays silent when a status is given", async () => {
        expect.assertions(2);

        const error = await create("PLAN_LIMIT", "the plan allows 1 site", { status: 402 });

        expect(error.status).toBe(402);
        expect(warn).not.toHaveBeenCalled();
    });

    it("warns under NODE_ENV=development", async () => {
        expect.assertions(1);

        vi.stubEnv("NODE_ENV", "development");

        await create("PLAN_LIMIT");

        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("stays silent under NODE_ENV=production", async () => {
        expect.assertions(1);

        vi.stubEnv("NODE_ENV", "production");

        await create("PLAN_LIMIT");

        expect(warn).not.toHaveBeenCalled();
    });

    it("stays silent when NODE_ENV is unset", async () => {
        expect.assertions(1);

        Reflect.deleteProperty(process.env, "NODE_ENV");

        await create("PLAN_LIMIT");

        expect(warn).not.toHaveBeenCalled();
    });

    it("stays silent, and does not throw, when `process` has no `env`", async () => {
        expect.assertions(2);

        const { LunoraError: Loaded } = await import("../src/base");

        vi.stubGlobal("process", {});

        expect(() => new Loaded("PLAN_LIMIT")).not.toThrow();
        expect(warn).not.toHaveBeenCalled();

        vi.unstubAllGlobals();
    });
});
