import { afterEach, describe, expect, it, vi } from "vitest";

import { declareAppJurisdiction, getAppJurisdiction, resetAppJurisdiction } from "../../../shared/app-jurisdiction";
import { resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";
import type { ExecutionContextLike } from "../src/create-worker";
import { createLunoraHandler, createWorker, withFrameworkWorker } from "../src/create-worker";
import { createDynamicShardRegistry } from "../src/dynamic-shard-registry";
import type { ShardNamespaceLike } from "../src/resolve-shard";
import { applyJurisdiction } from "../src/resolve-shard";
import { createShardClient } from "../src/shard-client";

/** Declare the app's jurisdiction, or leave the app declaring none. */
const declareWhenGiven = (declared: "eu" | "fedramp" | "us" | undefined): void => {
    if (declared !== undefined) {
        declareAppJurisdiction(declared);
    }
};

/**
 * Hand-written clients follow the jurisdiction the app declared on its schema.
 *
 * The generated worker records it with `declareAppJurisdiction`, and passes the same value to
 * `createWorker`, so a `createShardClient(env.SHARD, ...)` written by hand reaches the objects the
 * worker does. Durable Object ids differ per jurisdiction, which these doubles reproduce: the id for a
 * name is prefixed with the namespace view it came from, so "same object" is "same id".
 */

interface Recorder {
    /** `jurisdiction(...)` requests, in order. */
    pinnedTo: string[];
    /** The ids the stubs were opened with: `<view>:<name>`. */
    stubIds: string[];
}

/** A namespace whose ids carry the jurisdiction view they came from, like Durable Object ids do. */
const createNamespace = (): { namespace: ShardNamespaceLike; recorder: Recorder } => {
    const recorder: Recorder = { pinnedTo: [], stubIds: [] };
    const view = (label: string): ShardNamespaceLike => {
        return {
            get: (id) => {
                return {
                    fetch: async () => {
                        recorder.stubIds.push(String(id));

                        return Response.json({ result: null });
                    },
                };
            },
            idFromName: (name) => `${label}:${name}`,
        };
    };

    return {
        namespace: {
            ...view("global"),
            jurisdiction: (jurisdiction) => {
                recorder.pinnedTo.push(jurisdiction);

                return view(jurisdiction);
            },
        },
        recorder,
    };
};

const callOnce = async (namespace: ShardNamespaceLike, options?: Parameters<typeof createShardClient>[1]): Promise<void> => {
    await createShardClient(namespace, { shardKey: "org_1", ...options }).call("messages:list", {});
};

describe("createShardClient and the app's declared jurisdiction", () => {
    afterEach(() => {
        resetAppJurisdiction();
    });

    it("pins to the declared jurisdiction when the option is omitted", async () => {
        expect.assertions(2);

        declareAppJurisdiction("eu");

        const { namespace, recorder } = createNamespace();

        await callOnce(namespace);

        expect(recorder.pinnedTo).toStrictEqual(["eu"]);
        expect(recorder.stubIds).toStrictEqual(["eu:org_1"]);
    });

    it("lets an explicit jurisdiction win over the declared one", async () => {
        expect.assertions(2);

        declareAppJurisdiction("eu");

        const { namespace, recorder } = createNamespace();

        await callOnce(namespace, { jurisdiction: "us" });

        expect(recorder.pinnedTo).toStrictEqual(["us"]);
        expect(recorder.stubIds).toStrictEqual(["us:org_1"]);
    });

    it("pins to an explicit jurisdiction when the app declared none", async () => {
        expect.assertions(2);

        const { namespace, recorder } = createNamespace();

        await callOnce(namespace, { jurisdiction: "fedramp" });

        expect(recorder.pinnedTo).toStrictEqual(["fedramp"]);
        expect(recorder.stubIds).toStrictEqual(["fedramp:org_1"]);
    });

    it("changes nothing for an app that declared no jurisdiction: the namespace is never asked to pin", async () => {
        expect.assertions(2);

        const { namespace, recorder } = createNamespace();

        await callOnce(namespace);

        expect(recorder.pinnedTo).toStrictEqual([]);
        expect(recorder.stubIds).toStrictEqual(["global:org_1"]);
    });

    it("keeps addressing the un-pinned namespace with `jurisdiction: false`, even when the app declared one", async () => {
        expect.assertions(2);

        declareAppJurisdiction("eu");

        const { namespace, recorder } = createNamespace();

        await callOnce(namespace, { jurisdiction: false });

        expect(recorder.pinnedTo).toStrictEqual([]);
        expect(recorder.stubIds).toStrictEqual(["global:org_1"]);
    });

    it("keeps the opt-out through `.as()`, `.forShard()` and `.asSystem()`", async () => {
        expect.assertions(2);

        declareAppJurisdiction("eu");

        const { namespace, recorder } = createNamespace();

        await createShardClient(namespace, { jurisdiction: false }).as({ userId: "u1" }).forShard("u1").asSystem().call("messages:list", {});

        expect(recorder.pinnedTo).toStrictEqual([]);
        expect(recorder.stubIds).toStrictEqual(["global:u1"]);
    });

    it("follows a declaration made after the client was built, and keeps that namespace for derived clients", async () => {
        expect.assertions(2);

        const { namespace, recorder } = createNamespace();
        // Built before the declaration, as a module-scope client in a module the generated worker imports is.
        const client = createShardClient(namespace, { shardKey: "org_1" });

        declareAppJurisdiction("eu");
        await client.call("messages:list", {});

        // A changed declaration does not move a client that already resolved, nor the clients derived from it.
        resetAppJurisdiction();
        declareAppJurisdiction("us");
        await client.forShard("org_2").as({ userId: "u1" }).call("messages:list", {});

        expect(recorder.stubIds).toStrictEqual(["eu:org_1", "eu:org_2"]);
        expect(recorder.pinnedTo).toStrictEqual(["eu"]);
    });

    it("reads the declared jurisdiction through the exported getter", () => {
        expect.assertions(2);

        expect(getAppJurisdiction()).toBeUndefined();

        declareAppJurisdiction("fedramp");

        expect(getAppJurisdiction()).toBe("fedramp");
    });
});

describe("applyJurisdiction and the declared jurisdiction", () => {
    afterEach(() => {
        resetAppJurisdiction();
    });

    it.each([
        ["no declaration, no option", undefined, undefined, []],
        ["a declaration, no option", "eu", undefined, ["eu"]],
        ["a declaration, an explicit option", "eu", "us", ["us"]],
        ["a declaration, the opt-out", "eu", false, []],
        ["no declaration, an explicit option", undefined, "us", ["us"]],
        ["no declaration, the opt-out", undefined, false, []],
    ] as const)("%s", (_name, declared, option, expected) => {
        expect.assertions(1);

        declareWhenGiven(declared);

        const { namespace, recorder } = createNamespace();

        applyJurisdiction(namespace, option);

        expect(recorder.pinnedTo).toStrictEqual(expected);
    });
});

describe("the dynamic shard registry and the declared jurisdiction", () => {
    afterEach(() => {
        resetAppJurisdiction();
    });

    it.each([
        ["follows the declaration", undefined, ["eu"]],
        ["lets an explicit jurisdiction win", "us", ["us"]],
        ["keeps the un-pinned namespace with `false`", false, []],
    ] as const)("%s", (_name, option, expected) => {
        expect.assertions(1);

        declareAppJurisdiction("eu");

        const { namespace, recorder } = createNamespace();

        createDynamicShardRegistry({ env: { LUNORA_RELAY_SECRET: "secret" }, jurisdiction: option, namespace });

        expect(recorder.pinnedTo).toStrictEqual(expected);
    });
});

describe("a hand-written worker and the declared jurisdiction", () => {
    const fakeContext: ExecutionContextLike = { passThroughOnException: () => {}, waitUntil: () => {} };

    const serveOne = async (namespace: ShardNamespaceLike, jurisdiction?: "eu" | "us" | false): Promise<void> => {
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, jurisdiction, shardDO: namespace });

        await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "org_1" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );
    };

    afterEach(() => {
        resetAppJurisdiction();
    });

    it("reaches the same objects as a hand-written client, whichever way each is configured", async () => {
        expect.assertions(3);

        declareAppJurisdiction("eu");

        const worker = createNamespace();
        const client = createNamespace();

        await serveOne(worker.namespace);
        await callOnce(client.namespace);

        expect(worker.recorder.stubIds).toContain("eu:org_1");
        expect(client.recorder.stubIds).toStrictEqual(["eu:org_1"]);
        expect(worker.recorder.pinnedTo).toStrictEqual(client.recorder.pinnedTo);
    });

    it("keeps its explicit jurisdiction, and honours the opt-out", async () => {
        expect.assertions(2);

        declareAppJurisdiction("eu");

        const explicit = createNamespace();
        const optedOut = createNamespace();

        await serveOne(explicit.namespace, "us");
        await serveOne(optedOut.namespace, false);

        expect(explicit.recorder.pinnedTo).toStrictEqual(["us"]);
        expect(optedOut.recorder.pinnedTo).toStrictEqual([]);
    });

    it("is unchanged when the app declared none", async () => {
        expect.assertions(1);

        const { namespace, recorder } = createNamespace();

        await serveOne(namespace);

        expect(recorder.pinnedTo).toStrictEqual([]);
    });
});

describe("request-built workers on a runtime that cannot pin the declared jurisdiction", () => {
    const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";
    const fakeContext: ExecutionContextLike = { passThroughOnException: () => {}, waitUntil: () => {} };

    /** The local workerd's namespace: `.jurisdiction()` throws, and every stub opened is recorded. */
    const localNamespace = (served: string[]): ShardNamespaceLike => {
        return {
            get: (id) => {
                return {
                    fetch: async () => {
                        served.push(String(id));

                        return Response.json({ result: null });
                    },
                };
            },
            idFromName: (name) => name,
            jurisdiction: () => {
                throw new Error(WORKERD_ERROR);
            },
        };
    };

    const rpc = (): Request =>
        new Request("https://app.example/_lunora/rpc", {
            body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "org_1" }),
            headers: { "content-type": "application/json" },
            method: "POST",
        });

    const development = (served: string[]) => {
        return { SHARD: localNamespace(served), WORKER_ENV: "development" };
    };

    afterEach(() => {
        vi.restoreAllMocks();
        resetAppJurisdiction();
        resetJurisdictionPinState();
    });

    it.each([
        ["createLunoraHandler with an options object", () => createLunoraHandler({ allowUnauthenticatedShardAccess: true })],
        [
            "createLunoraHandler with an options factory",
            () =>
                createLunoraHandler((env) => {
                    return { allowUnauthenticatedShardAccess: true, shardDO: (env as { SHARD: ShardNamespaceLike }).SHARD };
                }),
        ],
        [
            "createLunoraHandler with a factory whose options read a private field",
            () =>
                createLunoraHandler((env) => {
                    class Options {
                        readonly #shard = (env as { SHARD: ShardNamespaceLike }).SHARD;

                        public readonly allowUnauthenticatedShardAccess = true;

                        public get shardDO(): ShardNamespaceLike {
                            return this.#shard;
                        }
                    }

                    return new Options();
                }),
        ],
        [
            "withFrameworkWorker with a factory returning frozen options",
            () => {
                const worker = withFrameworkWorker(
                    async () => new Response("framework"),
                    (env) => Object.freeze({ allowUnauthenticatedShardAccess: true, shardDO: (env as { SHARD: ShardNamespaceLike }).SHARD }),
                );

                return async (request: Request, env: unknown) => worker.fetch(request, env, fakeContext);
            },
        ],
        [
            "withFrameworkWorker with an options factory",
            () => {
                const worker = withFrameworkWorker(
                    async () => new Response("framework"),
                    (env) => {
                        return { allowUnauthenticatedShardAccess: true, shardDO: (env as { SHARD: ShardNamespaceLike }).SHARD };
                    },
                );

                return async (request: Request, env: unknown) => worker.fetch(request, env, fakeContext);
            },
        ],
    ])("%s judges the pin by the request's env, so development falls back", async (_name, makeHandler) => {
        expect.assertions(2);

        declareAppJurisdiction("eu");
        vi.spyOn(console, "warn").mockImplementation(() => {});

        const served: string[] = [];
        const response = await makeHandler()(rpc(), development(served), fakeContext);

        expect(response.status).toBe(200);
        expect(served).toStrictEqual(["org_1"]);
    });

    it("still refuses to run un-pinned when the request's env is a deployed one", async () => {
        expect.assertions(2);

        declareAppJurisdiction("eu");

        const served: string[] = [];

        await expect(
            Promise.resolve().then(async () => createLunoraHandler()(rpc(), { SHARD: localNamespace(served), WORKER_ENV: "production" }, fakeContext)),
        ).rejects.toThrow(WORKERD_ERROR);
        expect(served).toStrictEqual([]);
    });

    it("lets an explicit `env` win over the request's", async () => {
        expect.assertions(2);

        declareAppJurisdiction("eu");

        const served: string[] = [];
        const handler = createLunoraHandler({ allowUnauthenticatedShardAccess: true, env: { WORKER_ENV: "production" } });

        await expect(Promise.resolve().then(async () => handler(rpc(), development(served), fakeContext))).rejects.toThrow(WORKERD_ERROR);
        expect(served).toStrictEqual([]);
    });

    it("keeps an explicit `env: null` strict despite a development request env", async () => {
        expect.assertions(2);

        declareAppJurisdiction("eu");

        const served: string[] = [];

        const handler = createLunoraHandler({ allowUnauthenticatedShardAccess: true, env: null });

        await expect(Promise.resolve().then(async () => handler(rpc(), development(served), fakeContext))).rejects.toThrow(WORKERD_ERROR);
        expect(served).toStrictEqual([]);
    });

    it("keeps a bare createWorker strict on options a handler built from a development request", async () => {
        expect.assertions(2);

        declareAppJurisdiction("eu");
        vi.spyOn(console, "warn").mockImplementation(() => {});

        const served: string[] = [];
        const shared = { allowUnauthenticatedShardAccess: true, shardDO: localNamespace(served) };

        await createLunoraHandler(() => shared)(rpc(), development(served), fakeContext);

        expect(served).toStrictEqual(["org_1"]);
        expect(() => createWorker(shared)).toThrow(WORKERD_ERROR);
    });
});
