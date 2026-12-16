import { describe, expect, it } from "vitest";

import type { WranglerConfig } from "../src/cloudflare/wrangler-config";
import { mergeWranglerEnvironment, NON_INHERITABLE_KEYS } from "../src/cloudflare/wrangler-environment";

/**
 * Wrangler does not fall back to the top level for a non-inheritable key: a
 * declared environment that omits it simply has none. The merge has to model
 * that for every key in the table (`analytics` and `k2` included), and an env
 * that overrides one is a known rule, not an "unverified" key.
 */
describe(mergeWranglerEnvironment, () => {
    it("reports an environment as undeclared when env is null, instead of throwing", () => {
        expect.assertions(1);

        // A hand-written config can hold `"env": null`, which the type does not allow.
        const wrangler = { env: null, main: "src/worker.ts" } as unknown as WranglerConfig;

        expect(mergeWranglerEnvironment(wrangler, "staging").error).toMatch(/names no environment declared/u);
    });

    it("reports a selected environment block that is not an object, instead of throwing", () => {
        expect.assertions(2);

        const wrangler = { containers: [{ image: "./Dockerfile" }], env: { staging: null }, main: "src/worker.ts" } as unknown as WranglerConfig;
        const { error, merged } = mergeWranglerEnvironment(wrangler, "staging");

        expect(error).toBe("env.staging in wrangler.jsonc must be an object");
        expect(merged).toBe(wrangler);
    });

    it("does not read an inherited Object property as a declared environment", () => {
        expect.assertions(1);

        expect(mergeWranglerEnvironment({ env: {}, main: "src/worker.ts" }, "constructor").error).toMatch(/names no environment declared/u);
    });

    it("treats hyperdrive as non-inheritable, as wrangler does, so a top-level entry does not count for a named environment", () => {
        expect.assertions(2);

        const { merged } = mergeWranglerEnvironment({ env: { staging: {} }, hyperdrive: [{ binding: "HYPERDRIVE", id: "top-level" }] }, "staging");

        expect(NON_INHERITABLE_KEYS).toContain("hyperdrive");
        expect(merged.hyperdrive).toBeUndefined();
    });

    it.each(NON_INHERITABLE_KEYS)("does not inherit a top-level %s into a declared env", (key) => {
        expect.assertions(2);

        const wrangler = { env: { production: {} }, [key]: { marker: `top-level ${key}` } } as unknown as WranglerConfig;
        const { merged, unverifiedKeys } = mergeWranglerEnvironment(wrangler, "production");

        expect(merged[key]).toBeUndefined();
        expect(unverifiedKeys).toStrictEqual([]);
    });

    it.each(NON_INHERITABLE_KEYS)("uses an env's own %s without an unverified warning", (key) => {
        expect.assertions(2);

        const own = { marker: `production ${key}` };
        const wrangler = { env: { production: { [key]: own } }, [key]: { marker: `top-level ${key}` } } as unknown as WranglerConfig;
        const { merged, unverifiedKeys } = mergeWranglerEnvironment(wrangler, "production");

        expect(merged[key]).toBe(own);
        expect(unverifiedKeys).toStrictEqual([]);
    });
});
