import type { Provider } from "@openfeature/server-sdk";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import { defineFlags } from "../src/define-flags";
import { createFlags, resetFlags } from "../src/flags";
import { envProvider } from "../src/providers/env";
import type { MemoryFlagValue } from "../src/providers/memory";
import { memoryProvider } from "../src/providers/memory";

// A type alias (not an interface) so it is assignable to `JsonValue`'s index signature.
type Layout = { columns: number };

const make = <Output>(
    validate: (value: unknown) => StandardSchemaV1.Result<Output> | Promise<StandardSchemaV1.Result<Output>>,
): StandardSchemaV1<unknown, Output> => {
    return { "~standard": { validate, vendor: "test", version: 1 } };
};

/** Accepts `{ columns: number }`; a missing `columns` is filled in, to prove the OUTPUT is returned. */
const layoutSchema = make<Layout>((value) => {
    const input = value as { columns?: unknown };

    if (input.columns === undefined) {
        return { value: { columns: 1 } };
    }

    return typeof input.columns === "number" ? { value: { columns: input.columns } } : { issues: [{ message: "columns must be a number" }] };
});

// What a `@lunora/values` optional field infers: guards that an optional key still satisfies the reader's JSON constraint.
type Sparse = { bar: string; foo?: number };

const sparseSchema = make<Sparse>((value) => {
    return { value: value as Sparse };
});

const flagsFor = (map: Record<string, MemoryFlagValue>) => {
    const logger = { debug: vi.fn<() => void>(), error: vi.fn<() => void>(), info: vi.fn<() => void>(), warn: vi.fn<() => void>() };
    return { flags: createFlags(defineFlags({ logger, provider: memoryProvider(map) }), {}), logger };
};

describe("object flag schema", () => {
    afterEach(async () => {
        await resetFlags();
    });

    it("accepts a schema whose output has an optional field, and infers it", async () => {
        expect.assertions(2);

        const { flags } = flagsFor({ sparse: { bar: "b", foo: 1 } });
        const read = flags.object("sparse", { bar: "" }, undefined, { schema: sparseSchema });
        const details = flags.details.object("sparse", { bar: "" }, undefined, { schema: sparseSchema });

        expectTypeOf(read).toEqualTypeOf<Promise<Sparse>>();

        await expect(read).resolves.toStrictEqual({ bar: "b", foo: 1 });
        await expect(details).resolves.toMatchObject({ value: { bar: "b", foo: 1 } });
    });

    it("returns the schema output for a valid value", async () => {
        expect.assertions(1);

        const { flags } = flagsFor({ layout: {} });

        await expect(flags.object("layout", { columns: 2 }, undefined, { schema: layoutSchema })).resolves.toStrictEqual({ columns: 1 });
    });

    it("fails closed to the default with TYPE_MISMATCH and logs on an invalid shape", async () => {
        expect.assertions(4);

        const { flags, logger } = flagsFor({ layout: { columns: "wide" } });

        await expect(flags.object("layout", { columns: 2 }, undefined, { schema: layoutSchema })).resolves.toStrictEqual({ columns: 2 });

        const details = await flags.details.object("layout", { columns: 2 }, undefined, { schema: layoutSchema });

        expect(details.errorCode).toBe("TYPE_MISMATCH");
        expect(details.errorMessage).toBe("columns must be a number");
        expect(logger.error).toHaveBeenCalledTimes(2);
    });

    it("awaits an async schema", async () => {
        expect.assertions(2);

        const asyncSchema = make<Layout>(async (value) =>
            (value as { columns?: unknown }).columns === 3 ? { value: { columns: 30 } } : { issues: [{ message: "nope" }] },
        );
        const { flags } = flagsFor({ good: { columns: 3 }, bad: { columns: 4 } });

        await expect(flags.object("good", { columns: 0 }, undefined, { schema: asyncSchema })).resolves.toStrictEqual({ columns: 30 });
        await expect(flags.object("bad", { columns: 0 }, undefined, { schema: asyncSchema })).resolves.toStrictEqual({ columns: 0 });
    });

    it("does not share a verdict between schemas on the same key", async () => {
        expect.assertions(3);

        const strict = make<Layout>(() => {
            return { issues: [{ message: "always" }] };
        });
        const { flags } = flagsFor({ layout: { columns: 5 } });

        await expect(flags.object("layout", { columns: 2 }, undefined, { schema: strict })).resolves.toStrictEqual({ columns: 2 });
        await expect(flags.object("layout", { columns: 2 }, undefined, { schema: layoutSchema })).resolves.toStrictEqual({ columns: 5 });
        await expect(flags.object("layout", { columns: 2 })).resolves.toStrictEqual({ columns: 5 });
    });

    it("does not run the schema on the default for a missing flag, and keeps the provider error code", async () => {
        expect.assertions(3);

        const validate = vi.fn<(value: unknown) => StandardSchemaV1.Result<Layout> | Promise<StandardSchemaV1.Result<Layout>>>(
            layoutSchema["~standard"].validate,
        );
        const { flags } = flagsFor({});
        const details = await flags.details.object("missing", { columns: 2 }, undefined, { schema: make(validate) });

        expect(details.value).toStrictEqual({ columns: 2 });
        expect(details.errorCode).toBe("FLAG_NOT_FOUND");
        expect(validate).not.toHaveBeenCalled();
    });

    it("checks a provider's own DEFAULT-reason value, which is provider data, not the caller's default", async () => {
        expect.assertions(2);

        const served = { columns: "wide" };
        const provider: Provider = {
            metadata: { name: "default-variant" },
            resolveBooleanEvaluation: (_key, value) => Promise.resolve({ reason: "DEFAULT", value }),
            resolveNumberEvaluation: (_key, value) => Promise.resolve({ reason: "DEFAULT", value }),
            // `as never`: the provider deliberately serves a value outside the caller's `T`.
            resolveObjectEvaluation: () => Promise.resolve({ reason: "DEFAULT", value: served as never }),
            resolveStringEvaluation: (_key, value) => Promise.resolve({ reason: "DEFAULT", value }),
            runsOn: "server",
        };
        const flags = createFlags(defineFlags({ logger: { debug() {}, error() {}, info() {}, warn() {} }, provider: () => provider }), {});
        const details = await flags.details.object("layout", { columns: 2 }, undefined, { schema: layoutSchema });

        expect(details.value).toStrictEqual({ columns: 2 });
        expect(details.errorCode).toBe("TYPE_MISMATCH");
    });

    it("hands back an env provider's missing-flag default without running the schema", async () => {
        expect.assertions(2);

        const validate = vi.fn<(value: unknown) => StandardSchemaV1.Result<Layout> | Promise<StandardSchemaV1.Result<Layout>>>(() => {
            return { issues: [{ message: "a default must never be validated" }] };
        });
        const flags = createFlags(defineFlags({ provider: envProvider() }), {});
        const details = await flags.details.object("layout", { columns: 2 }, undefined, { schema: make(validate) });

        expect(details.value).toStrictEqual({ columns: 2 });
        expect(validate).not.toHaveBeenCalled();
    });

    it("runs a transforming schema on a configured value that equals the caller's default", async () => {
        expect.assertions(1);

        const doubling = make<Layout>((value) => {
            return { value: { columns: (value as Layout).columns * 10 } };
        });
        const { flags } = flagsFor({ layout: { columns: 2 } });

        await expect(flags.object("layout", { columns: 2 }, undefined, { schema: doubling })).resolves.toStrictEqual({ columns: 20 });
    });

    it.each([
        ["undefined", undefined],
        ["null", null],
        ["a string", "ok"],
        ["an object with neither issues nor value", {}],
        ["a value of undefined", { value: undefined }],
        ["issues that are not a list", { issues: "nope" }],
    ])("resolves the default, never throws, when an async schema resolves %s", async (_label, result) => {
        expect.assertions(2);

        const malformed = make<Layout>(() => Promise.resolve(result as never));
        const { flags } = flagsFor({ layout: { columns: 5 } });
        const details = await flags.details.object("layout", { columns: 2 }, undefined, { schema: malformed });

        expect(details.value).toStrictEqual({ columns: 2 });
        expect(details.errorCode).toBe("TYPE_MISMATCH");
    });

    it("contains a schema that throws", async () => {
        expect.assertions(2);

        const throwing = make<Layout>(() => {
            throw new Error("schema boom");
        });
        const { flags } = flagsFor({ layout: { columns: 5 } });
        const details = await flags.details.object("layout", { columns: 2 }, undefined, { schema: throwing });

        expect(details.value).toStrictEqual({ columns: 2 });
        expect(details.errorMessage).toBe("schema boom");
    });

    it("drops the rejected variant and metadata from the details the caller receives", async () => {
        expect.assertions(4);

        const provider: Provider = {
            metadata: { name: "variant-provider" },
            resolveBooleanEvaluation: (_key, value) => Promise.resolve({ reason: "DEFAULT", value }),
            resolveNumberEvaluation: (_key, value) => Promise.resolve({ reason: "DEFAULT", value }),
            // `as never`: the provider deliberately serves a value outside the caller's `T`.
            resolveObjectEvaluation: () =>
                Promise.resolve({ flagMetadata: { owner: "growth" }, reason: "TARGETING_MATCH", value: { columns: "wide" } as never, variant: "wide-arm" }),
            resolveStringEvaluation: (_key, value) => Promise.resolve({ reason: "DEFAULT", value }),
            runsOn: "server",
        };
        const flags = createFlags(defineFlags({ logger: { debug() {}, error() {}, info() {}, warn() {} }, provider: () => provider }), {});
        const details = await flags.details.object("layout", { columns: 2 }, undefined, { schema: layoutSchema });

        expect(details.errorCode).toBe("TYPE_MISMATCH");
        expect(details.variant).toBeUndefined();
        expect(details.flagMetadata).toStrictEqual({});
        expect(details.flagKey).toBe("layout");
    });

    it("treats a default with an undefined field as equal to the provider's decoded copy", async () => {
        expect.assertions(1);

        const validate = vi.fn<(value: unknown) => StandardSchemaV1.Result<Layout>>(() => {
            return { issues: [{ message: "a default must never be validated" }] };
        });
        // A provider that answers a missing flag the way the env one does, with a decoded copy of the default.
        const provider: Provider = {
            metadata: { name: "decoded-default" },
            resolveBooleanEvaluation: (_key, value) => Promise.resolve({ reason: "DEFAULT", value }),
            resolveNumberEvaluation: (_key, value) => Promise.resolve({ reason: "DEFAULT", value }),
            resolveObjectEvaluation: () => Promise.resolve({ reason: "DEFAULT", value: { columns: 2 } as never }),
            resolveStringEvaluation: (_key, value) => Promise.resolve({ reason: "DEFAULT", value }),
            runsOn: "server",
        };
        const flags = createFlags(defineFlags({ provider: () => provider }), {});

        await flags.object("layout", { columns: 2, note: undefined } as unknown as Layout, undefined, { schema: make(validate) });

        expect(validate).not.toHaveBeenCalled();
    });
});
