import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";
import type { ExecutionContextLike } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import type { ShardNamespaceLike } from "../src/resolve-shard";
import { createShardClient } from "../src/shard-client";

/**
 * A worker for an app that declares `.jurisdiction("eu")`, run in each environment
 * an app can run in. The namespace doubles reproduce the local runtime, whose
 * `.jurisdiction()` throws; the options are the shape the generated worker passes
 * (`env` rides along with `jurisdiction`).
 */
const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";

const fakeContext: ExecutionContextLike = { passThroughOnException: () => {}, waitUntil: () => {} };

/** A namespace that records which object answered, like a Durable Object namespace. */
const view = (label: string, log: string[]): ShardNamespaceLike => {
    return {
        get: () => {
            return {
                fetch: async () => {
                    log.push(label);

                    return Response.json({ result: null });
                },
            };
        },
        idFromName: (name) => name,
    };
};

/** The local runtime: asking for a jurisdiction throws. */
const localRuntimeNamespace = (label: string, log: string[]): ShardNamespaceLike => {
    return {
        ...view(label, log),
        jurisdiction: () => {
            throw new Error(WORKERD_ERROR);
        },
    };
};

/** A runtime that implements the pin. */
const pinningNamespace = (label: string, log: string[], pinnedTo: string[]): ShardNamespaceLike => {
    return {
        ...view(`${label}:UNPINNED`, log),
        jurisdiction: (jurisdiction) => {
            pinnedTo.push(`${label}:${jurisdiction}`);

            return view(`${label}:PINNED`, log);
        },
    };
};

describe("createWorker with a declared jurisdiction", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    describe("where the runtime cannot pin (the local workerd)", () => {
        it.each([
            ["`lunora dev` / `wrangler dev`", { WORKER_ENV: "development" }],
            ["a test pool", { NODE_ENV: "test", WORKER_ENV: "test" }],
        ])("builds and serves un-pinned under %s, warning once for every namespace", async (_name, env) => {
            expect.assertions(4);

            const log: string[] = [];
            const worker = createWorker({
                allowUnauthenticatedShardAccess: true,
                env,
                jurisdiction: "eu",
                schedulerDO: localRuntimeNamespace("scheduler", log),
                shardDO: localRuntimeNamespace("shard", log),
                voiceAgents: { support: localRuntimeNamespace("support", log) },
            });

            const response = await worker.fetch(
                new Request("https://app.example/_lunora/rpc", {
                    body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "__root__" }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
                env,
                fakeContext,
            );

            expect(response.status).toBeLessThan(500);
            expect(log).toContain("shard");
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0]?.[0]).toContain('jurisdiction("eu") was not applied to @lunora/runtime (shard)');
        });

        it.each([
            ["a deployed worker", { WORKER_ENV: "production" }],
            ["a deployed worker that still carries NODE_ENV=development", { NODE_ENV: "development", WORKER_ENV: "production" }],
            ["a worker whose env sets no environment", {}],
            ["a worker generated before `env` was passed", undefined],
            ["development with strict mode on", { LUNORA_JURISDICTION_STRICT: "1", WORKER_ENV: "development" }],
        ])("throws at construction for %s, so nothing runs un-pinned", (_name, env) => {
            expect.assertions(2);

            const log: string[] = [];

            expect(() => createWorker({ env, jurisdiction: "eu", shardDO: localRuntimeNamespace("shard", log) })).toThrow(WORKERD_ERROR);
            expect(warn).not.toHaveBeenCalled();
        });

        it("still fails closed on a scheduler namespace that cannot pin when the worker is deployed", () => {
            expect.assertions(1);

            const log: string[] = [];
            const pinnedTo: string[] = [];

            expect(() =>
                createWorker({
                    env: { WORKER_ENV: "production" },
                    jurisdiction: "eu",
                    schedulerDO: localRuntimeNamespace("scheduler", log),
                    shardDO: pinningNamespace("shard", log, pinnedTo),
                }),
            ).toThrow(WORKERD_ERROR);
        });
    });

    describe("where the runtime can pin", () => {
        it.each([
            ["development", { WORKER_ENV: "development" }],
            ["production", { WORKER_ENV: "production" }],
            ["development with strict mode on", { LUNORA_JURISDICTION_STRICT: "1", WORKER_ENV: "development" }],
            ["an env that sets nothing", {}],
            ["no env", undefined],
        ])("pins every namespace in %s and never warns", async (_name, env) => {
            expect.assertions(4);

            const log: string[] = [];
            const pinnedTo: string[] = [];
            const worker = createWorker({
                allowUnauthenticatedShardAccess: true,
                env,
                jurisdiction: "eu",
                schedulerDO: pinningNamespace("scheduler", log, pinnedTo),
                shardDO: pinningNamespace("shard", log, pinnedTo),
            });

            await worker.fetch(
                new Request("https://app.example/_lunora/rpc", {
                    body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "__root__" }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
                env ?? {},
                fakeContext,
            );

            expect(pinnedTo).toStrictEqual(["shard:eu", "scheduler:eu"]);
            expect(log).toContain("shard:PINNED");
            expect(log.filter((entry) => entry.endsWith(":UNPINNED"))).toStrictEqual([]);
            expect(warn).not.toHaveBeenCalled();
        });
    });

    describe("an app that declares no jurisdiction", () => {
        it.each([{ WORKER_ENV: "development" }, { WORKER_ENV: "production" }, undefined])(
            "never calls `.jurisdiction()` and never warns (env %j)",
            async (env) => {
                expect.assertions(3);

                const log: string[] = [];
                const throwing = vi.fn<() => never>(() => {
                    throw new Error(WORKERD_ERROR);
                });
                const worker = createWorker({
                    allowUnauthenticatedShardAccess: true,
                    env,
                    shardDO: { ...view("shard", log), jurisdiction: throwing },
                });

                await worker.fetch(
                    new Request("https://app.example/_lunora/rpc", {
                        body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "__root__" }),
                        headers: { "content-type": "application/json" },
                        method: "POST",
                    }),
                    env ?? {},
                    fakeContext,
                );

                expect(throwing).not.toHaveBeenCalled();
                expect(log).toStrictEqual(["shard"]);
                expect(warn).not.toHaveBeenCalled();
            },
        );
    });
});

describe("placement hints with a declared jurisdiction", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    /** A shard namespace that records the placement hint every stub was resolved with. */
    const hintRecordingNamespace = (pins: boolean): { hints: unknown[]; namespace: ShardNamespaceLike } => {
        const hints: unknown[] = [];
        const plain: ShardNamespaceLike = {
            get: () => {
                return { fetch: async () => Response.json({ result: null }) };
            },
            getByName: (_name, options) => {
                hints.push(options?.locationHint);

                return { fetch: async () => Response.json({ result: null }) };
            },
            idFromName: (name) => name,
        };
        const namespace: ShardNamespaceLike = {
            ...plain,
            jurisdiction: () => {
                if (!pins) {
                    throw new Error(WORKERD_ERROR);
                }

                return plain;
            },
        };

        return { hints, namespace };
    };

    /** The placement warnings logged so far. */
    const placementWarnings = (): string[] =>
        warn.mock.calls.map((call: unknown[]) => String(call[0])).filter((line: string) => line.includes("pins placement"));

    const serveOnce = async (namespace: ShardNamespaceLike, env: Record<string, unknown>): Promise<void> => {
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, env, jurisdiction: "eu", shardDO: namespace, shardRegion: () => "weur" });

        await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "org_1" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
            env,
            fakeContext,
        );
    };

    it("sends the hint, and does not claim a residency pin, when development skipped the pin", async () => {
        expect.assertions(2);

        const { hints, namespace } = hintRecordingNamespace(false);

        await serveOnce(namespace, { WORKER_ENV: "development" });

        expect(hints).toStrictEqual(["weur"]);
        expect(placementWarnings()).toStrictEqual([]);
    });

    it("still drops the hint, and says so, when the pin was applied", async () => {
        expect.assertions(2);

        const { hints, namespace } = hintRecordingNamespace(true);

        await serveOnce(namespace, { WORKER_ENV: "production" });

        expect(hints).toStrictEqual([undefined]);
        expect(placementWarnings()).toHaveLength(1);
    });
});

describe("several workers in one isolate", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    it("judges a worker given no `env` as strict, never by an earlier worker's development record", () => {
        expect.assertions(3);

        const log: string[] = [];

        // An earlier worker in the same isolate was told it is in development and falls back, as it should.
        const development = createWorker({ env: { WORKER_ENV: "development" }, jurisdiction: "eu", shardDO: localRuntimeNamespace("first", log) });

        // A later one was told nothing: `WorkerOptions.env` says its pin is then strict, whatever the isolate recorded.
        expect(development).toBeDefined();
        expect(() => createWorker({ jurisdiction: "eu", shardDO: localRuntimeNamespace("second", log) })).toThrow(WORKERD_ERROR);
        expect(() =>
            createWorker({ jurisdiction: "eu", schedulerDO: localRuntimeNamespace("scheduler", log), shardDO: pinningNamespace("shard", log, []) }),
        ).toThrow(WORKERD_ERROR);
    });

    it("never lets a later development worker relax the policy of an earlier deployed one", () => {
        expect.assertions(3);

        const log: string[] = [];
        const pinned = createWorker({ env: { WORKER_ENV: "production" }, jurisdiction: "eu", shardDO: pinningNamespace("shard", log, []) });

        // A development worker in the same isolate falls back, as it should for itself...
        const development = createWorker({ env: { WORKER_ENV: "development" }, jurisdiction: "eu", shardDO: localRuntimeNamespace("shard", log) });

        // ...but a call site with no env of its own now follows the strictest policy recorded, so it fails closed.
        expect(pinned).toBeDefined();
        expect(development).toBeDefined();
        expect(() => createShardClient(localRuntimeNamespace("client", log), { jurisdiction: "eu", shardKey: "org_1" })).toThrow(WORKERD_ERROR);
    });
});
