import { resolveShard } from "@lunora/platform";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recordRuntimeEnvironment, resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";
import { createShardDirectory } from "../src/cloudflare-host";
import { createWorkerPlatform } from "../src/platform";

const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";

/** A Durable Object namespace whose ids carry the jurisdiction view they came from. */
const createNamespace = (pins: boolean) => {
    const ids: string[] = [];
    const view = (label: string) => {
        return {
            get: (id: unknown) => {
                ids.push(String(id));

                return { fetch: async () => new Response("ok") };
            },
            idFromName: (name: string) => `${label}:${name}`,
        };
    };
    const namespace = {
        ...view("global"),
        jurisdiction: (jurisdiction: string) => {
            if (!pins) {
                throw new Error(WORKERD_ERROR);
            }

            return view(jurisdiction);
        },
    };

    return { ids, namespace: namespace as never };
};

/** The directory's jurisdiction view: optional in the contract, always present on the Cloudflare host. */
const jurisdictionView = (namespace: never, jurisdiction: "eu") => {
    const directory = createShardDirectory(namespace);

    if (directory.jurisdiction === undefined) {
        throw new Error("the Cloudflare shard directory must offer a jurisdiction view");
    }

    return directory.jurisdiction(jurisdiction);
};

describe("the Cloudflare shard directory's jurisdiction view", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    it("resolves ids inside the jurisdiction when the runtime can pin", () => {
        expect.assertions(2);

        const { ids, namespace } = createNamespace(true);

        resolveShard(jurisdictionView(namespace, "eu"), "shard-1");

        expect(ids).toStrictEqual(["eu:shard-1"]);
        expect(warn).not.toHaveBeenCalled();
    });

    it("falls back to the un-pinned namespace in development, where the runtime cannot pin, and warns once", () => {
        expect.assertions(2);

        recordRuntimeEnvironment({ WORKER_ENV: "development" });

        const { ids, namespace } = createNamespace(false);

        resolveShard(jurisdictionView(namespace, "eu"), "shard-1");

        expect(ids).toStrictEqual(["global:shard-1"]);
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("propagates the runtime's error when the worker is not in development", () => {
        expect.assertions(1);

        recordRuntimeEnvironment({ WORKER_ENV: "production" });

        expect(() => jurisdictionView(createNamespace(false).namespace, "eu")).toThrow(WORKERD_ERROR);
    });
});

describe("the Cloudflare worker platform's shard directory, built from the Worker's env alone", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    // Nothing has recorded an environment in this isolate: the composition root has to pass its own.
    const directoryFor = (workerEnv: Record<string, unknown>, namespace: never) => createWorkerPlatform({ ...workerEnv, SHARD: namespace }).directory("SHARD");

    it("falls back to the un-pinned namespace in development", () => {
        expect.assertions(3);

        const { ids, namespace } = createNamespace(false);
        const view = directoryFor({ WORKER_ENV: "development" }, namespace).jurisdiction?.("eu");

        expect(warn).toHaveBeenCalledTimes(1);
        expect(view === undefined ? undefined : resolveShard(view, "shard-1")).toBeDefined();
        expect(ids).toStrictEqual(["global:shard-1"]);
    });

    it.each([
        ["a deployed worker", { WORKER_ENV: "production" }],
        ["development with strict mode on", { LUNORA_JURISDICTION_STRICT: "1", WORKER_ENV: "development" }],
    ])("throws the runtime's error for %s", (_name, workerEnv) => {
        expect.assertions(1);

        expect(() => directoryFor(workerEnv, createNamespace(false).namespace).jurisdiction?.("eu")).toThrow(WORKERD_ERROR);
    });
});
