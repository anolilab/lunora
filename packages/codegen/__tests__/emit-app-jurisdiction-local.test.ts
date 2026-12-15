import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import type { Plugin } from "esbuild";
import { build } from "esbuild";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetAppJurisdiction } from "../../../shared/app-jurisdiction";
import { resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";
import { createShardClient } from "../../runtime/src/shard-client";
import { emitApp } from "../src/emit-app";
import baseOptions from "./emit-app-options";

/**
 * The generated worker for an app that declares `.jurisdiction("eu")`, bundled the way wrangler bundles a
 * Worker and run against the REAL runtime. The shard namespace is a double that throws what the local
 * workerd throws, so this covers the path `lunora dev` takes: the emitted `env` reaching `createWorker`,
 * and the pin being skipped in development and propagated everywhere else.
 */

const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";

const scratch = mkdtempSync(join(tmpdir(), "lunora-emit-app-jurisdiction-"));
const runtimeEntry = fileURLToPath(new URL("../../runtime/src/index.ts", import.meta.url));

const STUBS: Record<string, string> = {
    "./crons.js": "export const LUNORA_CRONS = [];",
    "./functions.js": "export const LUNORA_FUNCTIONS = {};",
    "./shard.js": "export const createShardDO = () => class ShardDO {};",
};

/** Serves the generated app's sibling modules from `modules`; `resolveDir` lets a stub import the runtime. */
const stubsFor = (modules: Record<string, string>): Plugin => {
    return {
        name: "generated-app-stubs",
        setup(pluginBuild) {
            pluginBuild.onResolve({ filter: /.*/ }, (arguments_) => (arguments_.path in modules ? { namespace: "stub", path: arguments_.path } : undefined));
            pluginBuild.onLoad({ filter: /.*/, namespace: "stub" }, (arguments_) => {
                return { contents: modules[arguments_.path], loader: "js", resolveDir: scratch };
            });
        },
    };
};

// eslint-disable-next-line vitest/require-top-level-describe -- every describe here bundles into `scratch`, so it goes once they all finish
afterAll(() => {
    rmSync(scratch, { force: true, recursive: true });
});

/** Bundle the emitted `app.ts` against the real runtime and import it, with `overrides` replacing stubbed sibling modules. */
const load = async (source: string, overrides: Record<string, string> = {}): Promise<{ defineApp: () => any }> => {
    const outfile = join(scratch, `app-${randomUUID()}.mjs`);

    await build({
        alias: { "@lunora/runtime": runtimeEntry },
        bundle: true,
        external: ["cloudflare:*", "node:*"],
        format: "esm",
        logLevel: "silent",
        outfile,
        platform: "node",
        plugins: [stubsFor({ ...STUBS, ...overrides })],
        stdin: { contents: source, loader: "ts", resolveDir: scratch },
    });

    return (await import(pathToFileURL(outfile).href)) as { defineApp: () => any };
};

/** A shard namespace that records what answered, and throws when asked to pin. */
const localRuntimeNamespace = (log: string[]) => {
    return {
        get: () => {
            return {
                fetch: async () => {
                    log.push("shard");

                    return Response.json({ result: null });
                },
            };
        },
        idFromName: (name: string) => name,
        jurisdiction: () => {
            throw new Error(WORKERD_ERROR);
        },
    };
};

const request = (): Request =>
    new Request("https://app.example/_lunora/rpc", {
        body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "__root__" }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });

const context = { passThroughOnException: () => {}, waitUntil: () => {} };

describe("the generated worker of an app that declares a jurisdiction, on a runtime that cannot pin", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        resetAppJurisdiction();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
        resetAppJurisdiction();
    });

    it("serves un-pinned in development, with one logged line", async () => {
        expect.assertions(4);

        const { defineApp } = await load(emitApp({ ...baseOptions, jurisdiction: "eu" }));
        const log: string[] = [];
        const app = defineApp()
            .shard(() => localRuntimeNamespace(log))
            .build();
        const env = { LUNORA_ADMIN_TOKEN: "admin", WORKER_ENV: "development" };

        const response = await app.fetch(request(), env, context);

        // The shard answered the dispatch and the worker returned its result: a client error would not do.
        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toStrictEqual({ result: null });
        expect(log).toContain("shard");
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it.each([
        ["a deployed worker", { WORKER_ENV: "production" }],
        ["an env that names no environment", {}],
        ["development with strict mode on", { LUNORA_JURISDICTION_STRICT: "1", WORKER_ENV: "development" }],
    ])("refuses to serve un-pinned for %s", async (_name, environment) => {
        expect.assertions(2);

        const { defineApp } = await load(emitApp({ ...baseOptions, jurisdiction: "eu" }));
        const log: string[] = [];
        const app = defineApp()
            .shard(() => localRuntimeNamespace(log))
            .build();

        await expect(Promise.resolve().then(async () => app.fetch(request(), environment, context))).rejects.toThrow(WORKERD_ERROR);
        expect(log).toStrictEqual([]);
    });

    it("is unchanged for an app that declares none: the namespace is never asked to pin", async () => {
        expect.assertions(4);

        const { defineApp } = await load(emitApp({ ...baseOptions }));
        const log: string[] = [];
        const app = defineApp()
            .shard(() => localRuntimeNamespace(log))
            .build();

        const response = await app.fetch(request(), { LUNORA_ADMIN_TOKEN: "admin", WORKER_ENV: "production" }, context);

        expect(response.status).toBe(200);
        // The shard handled the request, so a 200 from somewhere else (a route that never dispatched) would not pass.
        expect(log).toContain("shard");
        expect(warn).not.toHaveBeenCalled();
        await expect(response.json()).resolves.toStrictEqual({ result: null });
    });
});

/** Ids carry the jurisdiction view they came from, as Durable Object ids do, and every stub opened is recorded. */
const idRecordingNamespace = (stubIds: string[], pinnedTo: string[]) => {
    const view = (label: string) => {
        return {
            get: (id: unknown) => {
                return {
                    fetch: async () => {
                        stubIds.push(String(id));

                        return Response.json({ result: null });
                    },
                };
            },
            idFromName: (name: string) => `${label}:${name}`,
        };
    };

    return {
        ...view("global"),
        jurisdiction: (jurisdiction: string) => {
            pinnedTo.push(jurisdiction);

            return view(jurisdiction);
        },
    };
};

describe("a hand-written client in an app whose schema declares a jurisdiction", () => {
    beforeEach(() => {
        resetAppJurisdiction();
    });

    afterEach(() => {
        resetAppJurisdiction();
    });

    const serveThroughGeneratedWorker = async (source: string, stubIds: string[], pinnedTo: string[]): Promise<void> => {
        const { defineApp } = await load(source);
        const app = defineApp()
            .shard(() => idRecordingNamespace(stubIds, pinnedTo))
            .build();

        await app.fetch(request(), { LUNORA_ADMIN_TOKEN: "admin", WORKER_ENV: "production" }, context);
    };

    it("resolves the same Durable Object id as the generated worker", async () => {
        expect.assertions(3);

        const workerIds: string[] = [];
        const clientIds: string[] = [];

        await serveThroughGeneratedWorker(emitApp({ ...baseOptions, jurisdiction: "eu" }), workerIds, []);
        // The bundle declared the app's jurisdiction at module scope, as every isolate loading the generated worker does.
        await createShardClient(idRecordingNamespace(clientIds, []), { shardKey: "__root__" }).call("messages:list", {});

        expect(workerIds).toContain("eu:__root__");
        expect(clientIds).toStrictEqual(["eu:__root__"]);
        expect(workerIds.filter((id) => id.endsWith("__root__"))).toStrictEqual(clientIds);
    });

    it("still addresses the un-pinned id when the caller opts out with `jurisdiction: false`", async () => {
        expect.assertions(2);

        const clientIds: string[] = [];
        const pinnedTo: string[] = [];

        await serveThroughGeneratedWorker(emitApp({ ...baseOptions, jurisdiction: "eu" }), [], []);
        await createShardClient(idRecordingNamespace(clientIds, pinnedTo), { jurisdiction: false, shardKey: "__root__" }).call("messages:list", {});

        expect(clientIds).toStrictEqual(["global:__root__"]);
        expect(pinnedTo).toStrictEqual([]);
    });

    it("agrees with the generated worker on the un-pinned id when the schema declares none", async () => {
        expect.assertions(3);

        const workerIds: string[] = [];
        const clientIds: string[] = [];
        const pinnedTo: string[] = [];

        await serveThroughGeneratedWorker(emitApp({ ...baseOptions }), workerIds, pinnedTo);
        await createShardClient(idRecordingNamespace(clientIds, pinnedTo), { shardKey: "__root__" }).call("messages:list", {});

        expect(workerIds).toContain("global:__root__");
        expect(clientIds).toStrictEqual(["global:__root__"]);
        expect(pinnedTo).toStrictEqual([]);
    });
});

describe("a pinned and an unpinned generated app in one isolate", () => {
    beforeEach(() => {
        resetAppJurisdiction();
    });

    afterEach(() => {
        resetAppJurisdiction();
    });

    it.each([
        ["after", false],
        ["before", true],
    ])("keeps the unpinned app on its un-pinned objects when it loads %s the pinned one", async (_order, unpinnedFirst) => {
        expect.assertions(3);

        const pinnedIds: string[] = [];
        const unpinnedIds: string[] = [];
        const unpinnedPins: string[] = [];
        // Both bundles are imported before either serves, as a host that loads several apps does: the declaration the
        // pinned app makes at module scope is in place for every request the unpinned app serves. No reset in between.
        const bundles = unpinnedFirst
            ? [await load(emitApp({ ...baseOptions })), await load(emitApp({ ...baseOptions, jurisdiction: "eu" }))]
            : [await load(emitApp({ ...baseOptions, jurisdiction: "eu" })), await load(emitApp({ ...baseOptions }))];
        const [unpinned, pinned] = unpinnedFirst ? bundles : [bundles[1], bundles[0]];
        const environment = { LUNORA_ADMIN_TOKEN: "admin", WORKER_ENV: "production" };

        await pinned
            ?.defineApp()
            .shard(() => idRecordingNamespace(pinnedIds, []))
            .build()
            .fetch(request(), environment, context);
        await unpinned
            ?.defineApp()
            .shard(() => idRecordingNamespace(unpinnedIds, unpinnedPins))
            .build()
            .fetch(request(), environment, context);

        expect(pinnedIds).toContain("eu:__root__");
        expect(unpinnedIds).toContain("global:__root__");
        expect(unpinnedPins).toStrictEqual([]);
    });
});

/** Where the stubbed function module finds its namespace and leaves the client it built. */
interface StartupSlots {
    lunoraTestStartupClient?: ReturnType<typeof createShardClient>;
    lunoraTestStartupNamespace?: unknown;
}

describe("a hand-written client built while the generated worker's imports evaluate", () => {
    const slots = globalThis as StartupSlots;

    beforeEach(() => {
        resetAppJurisdiction();
    });

    afterEach(() => {
        delete slots.lunoraTestStartupNamespace;
        delete slots.lunoraTestStartupClient;
        resetAppJurisdiction();
    });

    it("reaches the same Durable Object id as the worker, though the declaration ran after it was built", async () => {
        expect.assertions(2);

        const workerIds: string[] = [];
        const clientIds: string[] = [];

        slots.lunoraTestStartupNamespace = idRecordingNamespace(clientIds, []);

        // A function module the generated app imports statically builds its client at module scope, so the client
        // exists before `declareAppJurisdiction` (in the app module's body) runs.
        const { defineApp } = await load(emitApp({ ...baseOptions, jurisdiction: "eu" }), {
            "./functions.js": [
                `import { createShardClient } from "@lunora/runtime";`,
                "const namespace = globalThis.lunoraTestStartupNamespace;",
                `globalThis.lunoraTestStartupClient = createShardClient(namespace, { shardKey: "__root__" });`,
                "export const LUNORA_FUNCTIONS = {};",
            ].join("\n"),
        });

        await defineApp()
            .shard(() => idRecordingNamespace(workerIds, []))
            .build()
            .fetch(request(), { LUNORA_ADMIN_TOKEN: "admin", WORKER_ENV: "production" }, context);
        await slots.lunoraTestStartupClient?.call("messages:list", {});

        expect(workerIds).toContain("eu:__root__");
        expect(clientIds).toStrictEqual(["eu:__root__"]);
    });
});
