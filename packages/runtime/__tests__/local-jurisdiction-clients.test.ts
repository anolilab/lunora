import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";
import { createDynamicShardRegistry } from "../src/dynamic-shard-registry";
import type { ShardNamespaceLike } from "../src/resolve-shard";
import { createShardClient } from "../src/shard-client";

/**
 * The `env` option on `createShardClient` and `createDynamicShardRegistry` is what lets a hand-written caller outside
 * the generated worker's isolate tell the local runtime (which cannot pin) from a deployed one.
 */
const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";

/** A namespace that, like the local runtime, throws when asked to pin; every id it hands out is un-pinned. */
const createLocalRuntimeNamespace = () => {
    const jurisdiction = vi.fn<(jurisdiction: string) => never>(() => {
        throw new Error(WORKERD_ERROR);
    });
    const stubIds: string[] = [];
    const namespace = {
        get: (id: unknown) => {
            return {
                fetch: async () => {
                    stubIds.push(String(id));

                    return Response.json({ result: null });
                },
            };
        },
        idFromName: (name: string) => `global:${name}`,
        jurisdiction,
    } as unknown as ShardNamespaceLike;

    return { jurisdiction, namespace, stubIds };
};

describe("createShardClient on a runtime that cannot pin", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    it("addresses the un-pinned namespace in development and warns once", async () => {
        expect.assertions(3);

        const { namespace, stubIds } = createLocalRuntimeNamespace();
        const client = createShardClient(namespace, { env: { WORKER_ENV: "development" }, jurisdiction: "eu", shardKey: "org_1" });

        await client.call("messages:list", {});
        await client.call("messages:list", {});

        expect(stubIds).toStrictEqual(["global:org_1", "global:org_1"]);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0]?.[0])).toContain('jurisdiction("eu") was not applied');
    });

    it.each([
        ["a deployed worker", { WORKER_ENV: "production" }],
        ["an env that names no environment", {}],
        ["development with strict mode on", { LUNORA_JURISDICTION_STRICT: "1", WORKER_ENV: "development" }],
        ["no env", undefined],
    ])("throws the runtime's error for %s, so nothing is addressed un-pinned", (_name, env) => {
        expect.assertions(2);

        const { namespace, stubIds } = createLocalRuntimeNamespace();

        expect(() => createShardClient(namespace, { env, jurisdiction: "eu", shardKey: "org_1" })).toThrow(WORKERD_ERROR);
        expect(stubIds).toStrictEqual([]);
    });

    it.each([{ WORKER_ENV: "development" }, { WORKER_ENV: "production" }, undefined])(
        "never asks the namespace to pin when no jurisdiction is given (env %j)",
        async (env) => {
            expect.assertions(3);

            const { jurisdiction, namespace, stubIds } = createLocalRuntimeNamespace();

            await createShardClient(namespace, { env, shardKey: "org_1" }).call("messages:list", {});

            expect(jurisdiction).not.toHaveBeenCalled();
            expect(stubIds).toStrictEqual(["global:org_1"]);
            expect(warn).not.toHaveBeenCalled();
        },
    );
});

describe("createDynamicShardRegistry on a runtime that cannot pin", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    it("builds against the un-pinned namespace in development and warns once", () => {
        expect.assertions(2);

        const { namespace } = createLocalRuntimeNamespace();

        expect(() =>
            createDynamicShardRegistry({ env: { LUNORA_RELAY_SECRET: "secret", WORKER_ENV: "development" }, jurisdiction: "eu", namespace }),
        ).not.toThrow();
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("throws the runtime's error when the worker is deployed", () => {
        expect.assertions(2);

        const { namespace } = createLocalRuntimeNamespace();

        expect(() => createDynamicShardRegistry({ env: { LUNORA_RELAY_SECRET: "secret", WORKER_ENV: "production" }, jurisdiction: "eu", namespace })).toThrow(
            WORKERD_ERROR,
        );
        expect(warn).not.toHaveBeenCalled();
    });
});
