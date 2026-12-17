import type { RemotePlan } from "@lunora/config/cloudflare";
import type { Plugin } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PlanViteRemoteOptions } from "../src/remote-bindings-plugin";
import { planViteRemoteBindings, remoteBindingsPlugin, withRemoteBindings } from "../src/remote-bindings-plugin";

/** Call a plugin's `config` hook regardless of whether it is a fn or `{ handler }`. */
const callConfig = (plugin: Plugin, command: "build" | "serve"): void => {
    const hook = plugin.config;
    const run = typeof hook === "function" ? hook : hook?.handler;

    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- fire-and-forget config hook in a unit test
    run?.call({} as never, {} as never, { command, mode: "development" } as never);
};

/** A materialize stub: a temp configPath + a disposer we can observe. */
const materializeWith = (configPath: string | undefined, onCleanup?: () => void) => () => {
    return {
        cleanup: onCleanup ?? ((): void => {}),
        configPath,
        remoteBindings: [],
        withheld: [],
    };
};

/** Remote-on plan options whose materializer is the injected stub. */
const remoteOnOptions = (materialize: PlanViteRemoteOptions["materialize"]): PlanViteRemoteOptions => {
    return { materialize, projectRoot: "/proj", readPreference: () => undefined, remoteEnv: "1" };
};

describe("planViteRemoteBindings", () => {
    it("is disabled when neither LUNORA_REMOTE nor lunora.json opts in", () => {
        expect.assertions(2);

        const plan = planViteRemoteBindings({
            materialize: materializeWith("/work/should-not-be-used.jsonc"),
            projectRoot: "/proj",
            readPreference: () => undefined,
            remoteEnv: undefined,
        });

        expect(plan.enabled).toBe(false);
        expect(plan.configPath).toBeUndefined();
    });

    it("enables + materializes a configPath when LUNORA_REMOTE=1", () => {
        expect.assertions(2);

        const plan = planViteRemoteBindings({
            materialize: materializeWith("/work/wrangler.remote.jsonc"),
            projectRoot: "/proj",
            readPreference: () => undefined,
            remoteEnv: "1",
        });

        expect(plan.enabled).toBe(true);
        expect(plan.configPath).toBe("/work/wrangler.remote.jsonc");
    });

    it("enables via the lunora.json `remote` preference when the env is unset", () => {
        expect.assertions(2);

        const plan = planViteRemoteBindings({
            materialize: materializeWith("/work/wrangler.remote.jsonc"),
            projectRoot: "/proj",
            readPreference: () => true,
            remoteEnv: undefined,
        });

        expect(plan.enabled).toBe(true);
        expect(plan.configPath).toBe("/work/wrangler.remote.jsonc");
    });

    it("lets LUNORA_REMOTE win over a lunora.json `remote: false`", () => {
        expect.assertions(1);

        const plan = planViteRemoteBindings({
            materialize: materializeWith("/work/wrangler.remote.jsonc"),
            projectRoot: "/proj",
            readPreference: () => false,
            remoteEnv: "true",
        });

        expect(plan.enabled).toBe(true);
    });

    it("stays enabled-but-configless when there is nothing to materialize", () => {
        expect.assertions(2);

        const plan = planViteRemoteBindings({
            materialize: () => {
                return { cleanup: () => {}, reason: "wrangler.jsonc not found", remoteBindings: [], withheld: [] };
            },
            projectRoot: "/proj",
            readPreference: () => true,
            remoteEnv: undefined,
        });

        expect(plan.enabled).toBe(true);
        expect(plan.configPath).toBeUndefined();
    });
});

describe("remote binding banner", () => {
    /** A materializer that flipped `DB` (D1) and `FILES` (R2) to remote. */
    const flippedMaterializer = () => {
        return {
            cleanup: (): void => {},
            configPath: "/work/wrangler.remote.jsonc",
            remoteBindings: [
                { binding: "DB", kind: "D1", path: [0], section: "d1_databases" as const },
                { binding: "FILES", kind: "R2", path: [0], section: "r2_buckets" as const },
            ],
            withheld: [],
        };
    };

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("labels each flipped binding as `NAME (kind)`", () => {
        expect.assertions(1);

        expect(planViteRemoteBindings(remoteOnOptions(flippedMaterializer)).bindings).toStrictEqual(["DB (D1)", "FILES (R2)"]);
    });

    it("prints the flipped bindings when it injects the temp config", () => {
        expect.assertions(1);

        const info = vi.spyOn(console, "info").mockImplementation(() => {});

        callConfig(remoteBindingsPlugin({}, remoteOnOptions(flippedMaterializer)), "serve");

        expect(info.mock.calls.some(([line]) => String(line).endsWith("remote bindings: DB (D1), FILES (R2) → deployed resources"))).toBe(true);
    });

    it("prints nothing about remote bindings when the project's own configPath wins", () => {
        expect.assertions(1);

        const info = vi.spyOn(console, "info").mockImplementation(() => {});

        callConfig(remoteBindingsPlugin({ configPath: "/user/wrangler.jsonc" }, remoteOnOptions(flippedMaterializer)), "serve");

        expect(info).not.toHaveBeenCalled();
    });

    it("names the flipped bindings on the BYO path", () => {
        expect.assertions(1);

        const info = vi.spyOn(console, "info").mockImplementation(() => {});

        callConfig(remoteBindingsPlugin(undefined, remoteOnOptions(flippedMaterializer)), "serve");

        expect(String(info.mock.calls[0]?.[0])).toContain("remote bindings (DB (D1), FILES (R2)) are materialized at /work/wrangler.remote.jsonc");
    });
});

describe("withRemoteBindings", () => {
    it("sets configPath on the cloudflare options when remote is on", () => {
        expect.assertions(1);

        const options = withRemoteBindings(
            {},
            {
                bindings: [],
                cleanup: () => {},
                configPath: "/work/wrangler.remote.jsonc",
                enabled: true,
                withheld: [],
            },
        );

        expect((options as { configPath?: string }).configPath).toBe("/work/wrangler.remote.jsonc");
    });

    it("is a no-op when remote mode is disabled", () => {
        expect.assertions(1);

        const options = withRemoteBindings({}, { bindings: [], cleanup: () => {}, enabled: false, withheld: [] });

        expect((options as { configPath?: string }).configPath).toBeUndefined();
    });

    it("never overrides a user-supplied configPath", () => {
        expect.assertions(1);

        const options = withRemoteBindings(
            { configPath: "/user/wrangler.jsonc" },
            {
                bindings: [],
                cleanup: () => {},
                configPath: "/work/wrangler.remote.jsonc",
                enabled: true,
                withheld: [],
            },
        );

        expect((options as { configPath?: string }).configPath).toBe("/user/wrangler.jsonc");
    });
});

describe("remoteBindingsPlugin", () => {
    it("materializes the temp config in the `config` hook, never at factory time", () => {
        expect.assertions(2);

        // Regression: materializing at factory time copied `wrangler.jsonc` BEFORE
        // `wranglerValidatorPlugin`'s `config` hook provisioned the inferred
        // bindings into it, so the dev worker booted against a snapshot missing
        // the binding Lunora had just written.
        let materializations = 0;
        const plugin = remoteBindingsPlugin(
            {},
            remoteOnOptions(() => {
                materializations += 1;

                return { cleanup: (): void => {}, configPath: "/work/wrangler.remote.jsonc", remoteBindings: [], withheld: [] };
            }),
        );

        expect(materializations).toBe(0);

        callConfig(plugin, "serve");

        expect(materializations).toBe(1);
    });

    it("hands each plan to onPlan, so the env check knows which bindings this session withholds", () => {
        expect.assertions(1);

        const onPlan = vi.fn<(plan: RemotePlan) => void>();
        // Withholding only happens in the temp config the plan writes, so it carries one.
        const plugin = remoteBindingsPlugin(
            {},
            remoteOnOptions(() => {
                return { cleanup: (): void => {}, configPath: "/work/wrangler.remote.jsonc", remoteBindings: [], withheld: [{ binding: "AI", kind: "ai" }] };
            }),
            onPlan,
        );

        vi.spyOn(console, "warn").mockImplementation(() => {});
        callConfig(plugin, "serve");

        expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ withheld: [{ binding: "AI", kind: "ai" }] }));
    });

    it("withholds nothing for the env check, and warns of nothing, when the user's configPath runs instead of the plan's", () => {
        expect.assertions(2);

        const onPlan = vi.fn<(plan: RemotePlan) => void>();
        const plugin = remoteBindingsPlugin(
            { configPath: "wrangler.custom.jsonc" },
            remoteOnOptions(() => {
                return { cleanup: (): void => {}, configPath: "/work/wrangler.remote.jsonc", remoteBindings: [], withheld: [{ binding: "AI", kind: "ai" }] };
            }),
            onPlan,
        );
        // `mockClear`: the spy is shared with earlier tests in this file, which this one must not count.
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        warn.mockClear();
        callConfig(plugin, "serve");

        expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ withheld: [] }));
        expect(warn).not.toHaveBeenCalled();
    });

    it("injects configPath into the shared options object during serve (deferred to hook time)", () => {
        expect.assertions(2);

        // Regression: the old wiring evaluated the serve check eagerly at factory
        // time — where Vite's resolved `command` is still undefined — so `configPath`
        // was always stripped and remote bindings never activated on `vite dev`.
        const options: { configPath?: string } = {};
        const plugin = remoteBindingsPlugin(options, remoteOnOptions(materializeWith("/work/wrangler.remote.jsonc")));

        // Before the `config` hook runs, nothing is injected.
        expect(options.configPath).toBeUndefined();

        callConfig(plugin, "serve");

        // The hook mutates the SAME object handed to `cloudflare()`.
        expect(options.configPath).toBe("/work/wrangler.remote.jsonc");
    });

    it("never injects configPath — or materializes — during a production build", () => {
        expect.assertions(2);

        let materializations = 0;
        const options: { configPath?: string } = {};
        const plugin = remoteBindingsPlugin(
            options,
            remoteOnOptions(() => {
                materializations += 1;

                return { cleanup: (): void => {}, configPath: "/work/wrangler.remote.jsonc", remoteBindings: [], withheld: [] };
            }),
        );

        callConfig(plugin, "build");

        expect(options.configPath).toBeUndefined();
        expect(materializations).toBe(0);
    });

    it("never overrides a user-supplied configPath, nor materializes a copy it would not run", () => {
        expect.assertions(2);

        let materializations = 0;
        const options: { configPath?: string } = { configPath: "/user/wrangler.jsonc" };
        const plugin = remoteBindingsPlugin(
            options,
            remoteOnOptions(() => {
                materializations += 1;

                return { cleanup: (): void => {}, configPath: "/work/wrangler.remote.jsonc", remoteBindings: [], withheld: [] };
            }),
        );

        callConfig(plugin, "serve");

        expect(options.configPath).toBe("/user/wrangler.jsonc");
        expect(materializations).toBe(0);
    });

    it('runs before the cloudflare plugin via enforce: "pre"', () => {
        expect.assertions(1);

        const plugin = remoteBindingsPlugin({}, { projectRoot: "/proj", readPreference: () => false, remoteEnv: undefined });

        expect(plugin.enforce).toBe("pre");
    });

    it("runs the materialized disposer on buildEnd and closeBundle", () => {
        expect.assertions(3);

        let calls = 0;
        const plugin = remoteBindingsPlugin(
            {},
            remoteOnOptions(
                materializeWith("/work/wrangler.remote.jsonc", () => {
                    calls += 1;
                }),
            ),
        );

        // Nothing is materialized yet, so the disposer is a no-op — it must read
        // the plan the `config` hook produces, not a factory-time capture.
        (plugin.buildEnd as () => void).call(plugin);

        expect(calls).toBe(0);

        callConfig(plugin, "serve");
        (plugin.buildEnd as () => void).call(plugin);

        expect(calls).toBe(1);

        (plugin.closeBundle as () => void).call(plugin);

        // The real disposer is idempotent; the plugin fires on both hooks.
        expect(calls).toBe(2);
    });

    it("re-points configPath at the new temp config when `config` runs twice", () => {
        expect.assertions(2);

        // A second `config` pass unlinks temp A and materializes temp B. The
        // injected path from the first pass is still sitting on the shared
        // options object, and `withRemoteBindings` reads any `configPath` there as
        // the user's explicit choice — so it left the cloudflare plugin pointed at
        // a file that had just been deleted. A materializer answering the same
        // path twice cannot see this; a real one mints a fresh temp file per call.
        const paths = ["/work/wrangler.remote.a.jsonc", "/work/wrangler.remote.b.jsonc"];
        const options: { configPath?: string } = {};
        const plugin = remoteBindingsPlugin(
            options,
            remoteOnOptions(() => {
                return { cleanup: (): void => {}, configPath: paths.shift(), remoteBindings: [], withheld: [] };
            }),
        );

        callConfig(plugin, "serve");

        expect(options.configPath).toBe("/work/wrangler.remote.a.jsonc");

        callConfig(plugin, "serve");

        expect(options.configPath).toBe("/work/wrangler.remote.b.jsonc");
    });

    it("disposes the previous temp config when `config` runs twice", () => {
        expect.assertions(1);

        let calls = 0;
        const plugin = remoteBindingsPlugin(
            {},
            remoteOnOptions(
                materializeWith("/work/wrangler.remote.jsonc", () => {
                    calls += 1;
                }),
            ),
        );

        callConfig(plugin, "serve");
        callConfig(plugin, "serve");

        expect(calls).toBe(1);
    });
});

describe("remoteBindingsPlugin under lunora dev --remote-data", () => {
    const PERSIST = "/proj/.lunora/remote-data/staging";
    const VARS = { LUNORA_REMOTE_DATA_ENV: "staging", LUNORA_REMOTE_DATA_KEY: "k", LUNORA_REMOTE_DATA_PROXY: "http://127.0.0.1:4100/frame" };
    const session = (worker: boolean): string =>
        JSON.stringify({
            environment: "staging",
            origin: "https://app-staging.example.workers.dev",
            writable: false,
            ...(worker ? { worker: { ackUrl: "http://127.0.0.1:4100/ack", persistDirectory: PERSIST, vars: VARS } } : {}),
        });

    /** Session options: remote bindings left off by env and config, so only the session can turn them on. */
    const sessionOptions = (
        value: string,
        materialize: PlanViteRemoteOptions["materialize"] = materializeWith("/work/wrangler.remote.jsonc"),
        acknowledge: PlanViteRemoteOptions["acknowledge"] = async () => {},
    ): PlanViteRemoteOptions => {
        return { acknowledge, materialize, projectRoot: "/proj", readPreference: () => false, remoteDataSession: value, remoteEnv: undefined };
    };

    /** Run the `configureServer` hook, where the plugin confirms the wiring to `lunora dev`. */
    const configureServer = async (plugin: Plugin): Promise<void> => {
        const hook = plugin.configureServer;
        const run = typeof hook === "function" ? hook : hook?.handler;

        await run?.call({} as never, {} as never);
    };

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("runs the worker on a temp config carrying the session vars, remote bindings on, the mirror persisted apart", () => {
        expect.assertions(3);

        let materialized: { remote: boolean; vars?: Readonly<Record<string, string>> } | undefined;
        const options: { configPath?: string; persistState?: unknown } = {};
        const plugin = remoteBindingsPlugin(
            options,
            sessionOptions(session(true), (input) => {
                materialized = input;

                return { cleanup: (): void => {}, configPath: "/work/wrangler.remote.jsonc", remoteBindings: [], withheld: [] };
            }),
        );

        vi.spyOn(console, "warn").mockImplementation(() => {});
        callConfig(plugin, "serve");

        expect(materialized).toMatchObject({ remote: true, vars: VARS });
        expect(options.configPath).toBe("/work/wrangler.remote.jsonc");
        expect(options.persistState).toStrictEqual({ path: PERSIST });
    });

    it("confirms to lunora dev, once the worker is wired, that it follows the session", async () => {
        expect.assertions(2);

        const acknowledge = vi.fn<NonNullable<PlanViteRemoteOptions["acknowledge"]>>(async () => {});
        const plugin = remoteBindingsPlugin({}, sessionOptions(session(true), undefined, acknowledge));

        vi.spyOn(console, "warn").mockImplementation(() => {});
        callConfig(plugin, "serve");
        await configureServer(plugin);

        expect(acknowledge).toHaveBeenCalledTimes(1);
        expect(acknowledge.mock.calls[0]?.[0]).toMatchObject({ environment: "staging", worker: { persistDirectory: PERSIST } });
    });

    it("fails the dev server when lunora dev does not take the confirmation", async () => {
        expect.assertions(1);

        const plugin = remoteBindingsPlugin(
            {},
            sessionOptions(session(true), undefined, async () => {
                throw new Error("session ended");
            }),
        );

        vi.spyOn(console, "warn").mockImplementation(() => {});
        callConfig(plugin, "serve");

        await expect(configureServer(plugin)).rejects.toThrow(/session ended/u);
    });

    it("confirms nothing when another process runs the shards, or no session runs", async () => {
        expect.assertions(1);

        const acknowledge = vi.fn<NonNullable<PlanViteRemoteOptions["acknowledge"]>>(async () => {});
        const sidecar = remoteBindingsPlugin({}, sessionOptions(session(false), undefined, acknowledge));
        const none = remoteBindingsPlugin({}, { acknowledge, projectRoot: "/proj", readPreference: () => false, remoteDataSession: "", remoteEnv: undefined });

        vi.spyOn(console, "warn").mockImplementation(() => {});
        callConfig(sidecar, "serve");
        callConfig(none, "serve");
        await configureServer(sidecar);
        await configureServer(none);

        expect(acknowledge).not.toHaveBeenCalled();
    });

    it("says in the dev terminal where the shard rows come from", () => {
        expect.assertions(1);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        callConfig(remoteBindingsPlugin({}, sessionOptions(session(true))), "serve");

        expect(warn.mock.calls.flat().join("\n")).toMatch(/Data: LIVE from staging \(https:\/\/app-staging\.example\.workers\.dev\), read-only/u);
    });

    it.each([
        ["the BYO path (cloudflare: false)", undefined, /cloudflare: false/u],
        ["a user-supplied configPath", { configPath: "/user/wrangler.jsonc" }, /\/user\/wrangler\.jsonc/u],
        ["remote bindings turned off", { remoteBindings: false }, /remoteBindings: false/u],
    ])("refuses to start rather than serve local rows on %s", (_name, options, message) => {
        expect.assertions(1);

        vi.spyOn(console, "warn").mockImplementation(() => {});

        expect(() => {
            callConfig(remoteBindingsPlugin(options, sessionOptions(session(true))), "serve");
        }).toThrow(message);
    });

    it("refuses to start when no temp config could be written", () => {
        expect.assertions(1);

        vi.spyOn(console, "warn").mockImplementation(() => {});

        expect(() => {
            callConfig(
                remoteBindingsPlugin(
                    {},
                    sessionOptions(session(true), () => {
                        return { cleanup: (): void => {}, reason: "wrangler.jsonc not found", remoteBindings: [], withheld: [] };
                    }),
                ),
                "serve",
            );
        }).toThrow(/wrangler\.jsonc not found/u);
    });

    describe("on a config that declares the session's wrangler environment", () => {
        const materializeStaging = (input: Parameters<NonNullable<PlanViteRemoteOptions["materialize"]>>[0]) => {
            return {
                cleanup: (): void => {},
                configPath: "/work/wrangler.remote.jsonc",
                ...(input.environment === undefined ? {} : { environment: input.environment }),
                remoteBindings: [],
                withheld: [],
            };
        };

        afterEach(() => {
            vi.unstubAllEnvs();
        });

        it("edits that environment's bindings and makes the Cloudflare plugin run it", () => {
            expect.assertions(2);

            let materialized: { environment?: string } | undefined;

            vi.stubEnv("CLOUDFLARE_ENV", "");
            vi.spyOn(console, "warn").mockImplementation(() => {});
            callConfig(
                remoteBindingsPlugin(
                    {},
                    sessionOptions(session(true), (input) => {
                        materialized = input;

                        return materializeStaging(input);
                    }),
                ),
                "serve",
            );

            expect(materialized?.environment).toBe("staging");
            expect(process.env["CLOUDFLARE_ENV"]).toBe("staging");
        });

        it("refuses to start when CLOUDFLARE_ENV selects another environment", () => {
            expect.assertions(1);

            vi.stubEnv("CLOUDFLARE_ENV", "production");
            vi.spyOn(console, "warn").mockImplementation(() => {});

            expect(() => {
                callConfig(remoteBindingsPlugin({}, sessionOptions(session(true), materializeStaging)), "serve");
            }).toThrow(/CLOUDFLARE_ENV selects "production", but the session's vars and remote bindings are on env\.staging/u);
        });

        it("takes back its own export when a vite.config reload hands the next pass to a fresh plugin", () => {
            expect.assertions(2);

            const topLevel = (): ReturnType<NonNullable<PlanViteRemoteOptions["materialize"]>> => {
                return { cleanup: (): void => {}, configPath: "/work/wrangler.remote.jsonc", remoteBindings: [], withheld: [] };
            };

            vi.stubEnv("CLOUDFLARE_ENV", "");
            vi.spyOn(console, "warn").mockImplementation(() => {});
            callConfig(remoteBindingsPlugin({}, sessionOptions(session(true), materializeStaging)), "serve");

            // The reloaded config no longer declares env.staging: the session falls back to the top level.
            expect(() => {
                callConfig(remoteBindingsPlugin({}, sessionOptions(session(true), topLevel)), "serve");
            }).not.toThrow();
            expect(process.env["CLOUDFLARE_ENV"]).toBeUndefined();
        });
    });

    it("leaves the worker alone when another process runs the shards (the framework-worker sidecar)", () => {
        expect.assertions(2);

        const options: { configPath?: string; persistState?: unknown } = {};

        vi.spyOn(console, "warn").mockImplementation(() => {});
        callConfig(remoteBindingsPlugin(options, sessionOptions(session(false))), "serve");

        expect(options.configPath).toBeUndefined();
        expect(options.persistState).toBeUndefined();
    });
});
