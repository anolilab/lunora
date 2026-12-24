import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildBindingManifest } from "@lunora/config/cloudflare";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CloudCommandDeps } from "../../src/commands/cloud/handler";
import { runCloudCommand } from "../../src/commands/cloud/handler";
import { deployToCloud } from "../../src/util/cloud-client";
import type { Logger } from "../../src/util/logger";
import { createLogger } from "../../src/util/logger";
import { TERMINAL_CONTROL } from "../helpers/terminal-control";

const capturingLogger = (): { errors: string[]; infos: string[]; logger: Logger; successes: string[]; warnings: string[] } => {
    const errors: string[] = [];
    const infos: string[] = [];
    const successes: string[] = [];
    const warnings: string[] = [];

    return {
        errors,
        infos,
        logger: {
            error: (message) => errors.push(message),
            info: (message) => infos.push(message),
            success: (message) => successes.push(message),
            warn: (message) => warnings.push(message),
        },
        successes,
        warnings,
    };
};

const deps = (over: Partial<CloudCommandDeps> = {}): Partial<CloudCommandDeps> => {
    return {
        deployFn: async () => {
            return { status: "live" };
        },
        env: { LUNORA_CLOUD_URL: "https://cloud", LUNORA_DEPLOY_KEY: "dk_secret" },
        readBundleBase64: () => "YnVuZGxl",
        readWrangler: () => {
            return {
                config: { durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] }, name: "app", triggers: { crons: ["0 0 * * *"] } },
                path: "/x/wrangler.jsonc",
            };
        },
        ejectFn: async () => {
            return {
                projectSlug: "acme",
                scriptName: "acme-v3",
                snapshot: new Response('{"table":"users"}\n{"end":true,"rows":1}\n').body as ReadableStream<Uint8Array>,
                url: "https://acme.lunora.app",
            };
        },
        rollbackFn: async () => {
            return { scriptName: "app-v2", version: 2 };
        },
        writeEjectFile: () => Promise.resolve(),
        ...over,
    };
};

describe("lunora cloud", () => {
    it("rejects an unknown subcommand", async () => {
        expect.assertions(2);

        const { errors, logger } = capturingLogger();
        const result = await runCloudCommand({ argument: ["frobnicate"], cwd: "/x", deps: deps(), logger });

        expect(result.code).toBe(1);
        expect(errors[0]).toMatch(/unknown subcommand/);
    });

    it("errors when the deploy key is absent (never a flag/file)", async () => {
        expect.assertions(2);

        const { errors, logger } = capturingLogger();
        const result = await runCloudCommand({
            argument: ["deploy"],
            cwd: "/x",
            deps: deps({ env: { LUNORA_CLOUD_URL: "https://cloud" } }),
            logger,
            project: "prj_1",
            bundlePath: "dist/index.js",
        });

        expect(result.code).toBe(1);
        expect(errors[0]).toMatch(/LUNORA_DEPLOY_KEY/);
    });

    it("errors when the API URL is absent", async () => {
        expect.assertions(2);

        const { errors, logger } = capturingLogger();
        const result = await runCloudCommand({
            argument: ["deploy"],
            cwd: "/x",
            deps: deps({ env: { LUNORA_DEPLOY_KEY: "dk" } }),
            logger,
            project: "prj_1",
            bundlePath: "b",
        });

        expect(result.code).toBe(1);
        expect(errors[0]).toMatch(/LUNORA_CLOUD_URL/);
    });

    it("deploys: sends the wrangler manifest + bundle and reports live", async () => {
        expect.assertions(3);

        const { logger, successes } = capturingLogger();
        const deployFn = vi.fn<CloudCommandDeps["deployFn"]>(async () => {
            return { status: "live" };
        });

        const result = await runCloudCommand({
            argument: ["deploy"],
            branch: "feat/x",
            bundlePath: "dist/index.js",
            cwd: "/x",
            deps: deps({ deployFn }),
            kind: "preview",
            logger,
            project: "prj_1",
        });

        expect(result).toStrictEqual({ code: 0, outcome: "live" });
        expect(successes[0]).toMatch(/live/);
        expect(deployFn).toHaveBeenCalledWith(
            expect.objectContaining({
                apiUrl: "https://cloud",
                branch: "feat/x",
                bundle: "YnVuZGxl",
                cronSpecs: ["0 0 * * *"],
                deployKey: "dk_secret",
                kind: "preview",
                manifest: { bindings: [{ binding: "SHARD", className: "ShardDO", sqlite: false, type: "durable_object" }] },
                projectId: "prj_1",
                scriptName: "app",
            }),
            expect.any(Function),
        );
    });

    it("deploy --out writes the request body it would upload, without a key or URL", async () => {
        expect.assertions(4);

        const writes: { content: string; path: string }[] = [];
        const deployFn = vi.fn<CloudCommandDeps["deployFn"]>();
        const { logger } = capturingLogger();

        const result = await runCloudCommand({
            argument: ["deploy"],
            bundlePath: "dist/index.js",
            cwd: "/x",
            deps: deps({
                deployFn,
                // No LUNORA_DEPLOY_KEY / LUNORA_CLOUD_URL: writing a file authenticates nothing.
                env: {},
                writeDeployBody: (path, content) => {
                    writes.push({ content, path });

                    return Promise.resolve();
                },
            }),
            logger,
            out: "out/release.json",
        });

        expect(result).toStrictEqual({ code: 0, outcome: "/x/out/release.json" });
        expect(deployFn).not.toHaveBeenCalled();
        expect(writes.map((write) => write.path)).toStrictEqual(["/x/out/release.json"]);
        // The body the upload sends, minus routing the caller did not give — and no key.
        expect(JSON.parse(writes[0]?.content ?? "")).toStrictEqual({
            bundle: "YnVuZGxl",
            cronSpecs: ["0 0 * * *"],
            manifest: { bindings: [{ binding: "SHARD", className: "ShardDO", sqlite: false, type: "durable_object" }] },
            scriptName: "app",
        });
    });

    it("deploy --out carries the same body the upload sends when routing is given", async () => {
        expect.assertions(1);

        let uploaded: unknown;
        let written: unknown;
        const { logger } = capturingLogger();
        const common = { argument: ["deploy"], branch: "feat/x", bundlePath: "dist/index.js", cwd: "/x", kind: "preview", logger, project: "prj_1" };

        await runCloudCommand({
            ...common,
            deps: deps({
                deployFn: async (options) => {
                    // The transport fields are the upload's own; the rest is the body.
                    uploaded = Object.fromEntries(Object.entries(options).filter(([key]) => key !== "apiUrl" && key !== "deployKey"));

                    return { status: "live" };
                },
            }),
        });
        await runCloudCommand({
            ...common,
            deps: deps({
                writeDeployBody: (_path, content) => {
                    written = JSON.parse(content);

                    return Promise.resolve();
                },
            }),
            out: "release.json",
        });

        expect(written).toStrictEqual(uploaded);
    });

    it("deploy --out still refuses a project with no wrangler config", async () => {
        expect.assertions(3);

        const writeDeployBody = vi.fn<CloudCommandDeps["writeDeployBody"]>();
        const { errors, logger } = capturingLogger();

        const result = await runCloudCommand({
            argument: ["deploy"],
            bundlePath: "dist/index.js",
            cwd: "/x",
            deps: deps({ readWrangler: () => undefined, writeDeployBody }),
            logger,
            out: "release.json",
        });

        expect(result.code).toBe(1);
        expect(writeDeployBody).not.toHaveBeenCalled();
        expect(errors[0]).toMatch(/no readable wrangler config/);
    });

    it("deploys: every binding type in the manifest passes through, with the compatibility settings", async () => {
        expect.assertions(3);

        const config = {
            ai: { binding: "AI" },
            analytics_engine_datasets: [{ binding: "EVENTS", dataset: "events" }],
            browser: { binding: "BROWSER" },
            compatibility_date: "2026-01-01",
            compatibility_flags: ["nodejs_compat"],
            containers: [{ class_name: "Box" }],
            d1_databases: [{ binding: "DB", database_name: "db" }],
            durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
            hyperdrive: [{ binding: "PG", id: "hd_1" }],
            images: { binding: "IMAGES" },
            kv_namespaces: [{ binding: "CACHE" }],
            name: "app",
            pipelines: [{ binding: "PIPE", pipeline: "p" }],
            queues: { consumers: [{ queue: "jobs" }], producers: [{ binding: "JOBS", queue: "jobs" }] },
            r2_buckets: [{ binding: "FILES", bucket_name: "files" }],
            vectorize: [{ binding: "SEARCH", index_name: "idx" }],
            workflows: [{ binding: "FLOW", class_name: "Flow", name: "flow" }],
        };
        const deployFn = vi.fn<CloudCommandDeps["deployFn"]>(async () => {
            return { status: "live" };
        });
        const { logger, warnings } = capturingLogger();

        await runCloudCommand({
            argument: ["deploy"],
            bundlePath: "b",
            cwd: "/x",
            deps: deps({
                deployFn,
                readWrangler: () => {
                    return { config, path: "/x/wrangler.jsonc" };
                },
            }),
            logger,
            project: "prj_1",
        });

        const sent = deployFn.mock.calls[0]?.[0];

        expect(sent?.manifest).toStrictEqual({
            bindings: buildBindingManifest(config).bindings,
            compatibilityDate: "2026-01-01",
            compatibilityFlags: ["nodejs_compat"],
        });
        expect(new Set(sent?.manifest.bindings.map((binding) => binding.type))).toStrictEqual(
            new Set([
                "ai",
                "analytics_engine",
                "browser",
                "container",
                "d1",
                "durable_object",
                "hyperdrive",
                "images",
                "kv",
                "pipeline",
                "queue_consumer",
                "queue_producer",
                "r2",
                "vectorize",
                "workflow",
            ]),
        );
        expect(warnings).toStrictEqual([]);
    });

    it("deploys: carries the wrangler vars in the manifest the release stores", async () => {
        expect.assertions(1);

        const deployFn = vi.fn<CloudCommandDeps["deployFn"]>(async () => {
            return { status: "live" };
        });

        await runCloudCommand({
            argument: ["deploy"],
            bundlePath: "b",
            cwd: "/x",
            deps: deps({
                deployFn,
                readWrangler: () => {
                    return { config: { name: "app", vars: { APP_BASE_URL: "https://app.example" } }, path: "/x/wrangler.jsonc" };
                },
            }),
            logger: capturingLogger().logger,
            project: "prj_1",
        });

        expect(deployFn.mock.calls[0]?.[0].manifest.vars).toStrictEqual({ APP_BASE_URL: "https://app.example" });
    });

    it("deploys: refuses a non-string var by name rather than rebinding it as text", async () => {
        expect.assertions(3);

        const deployFn = vi.fn<CloudCommandDeps["deployFn"]>(async () => {
            return { status: "live" };
        });
        const { errors, logger } = capturingLogger();

        const result = await runCloudCommand({
            argument: ["deploy"],
            bundlePath: "b",
            cwd: "/x",
            deps: deps({
                deployFn,
                readWrangler: () => {
                    return { config: { name: "app", vars: { LIMIT: 3, NAME: "x" } }, path: "/x/wrangler.jsonc" };
                },
            }),
            logger,
            project: "prj_1",
        });

        expect(result.code).toBe(1);
        expect(deployFn).not.toHaveBeenCalled();
        expect(errors[0]).toMatch(/not strings: LIMIT\./);
    });

    it("deploys: warns about unmodelled wrangler sections but still deploys", async () => {
        expect.assertions(3);

        const deployFn = vi.fn<CloudCommandDeps["deployFn"]>(async () => {
            return { status: "live" };
        });
        const { logger, warnings } = capturingLogger();

        const result = await runCloudCommand({
            argument: ["deploy"],
            bundlePath: "b",
            cwd: "/x",
            deps: deps({
                deployFn,
                readWrangler: () => {
                    return { config: { mtls_certificates: [], name: "app" }, path: "/x/wrangler.jsonc" };
                },
            }),
            logger,
            project: "prj_1",
        });

        expect(result.code).toBe(0);
        expect(deployFn).toHaveBeenCalledTimes(1);
        expect(warnings[0]).toMatch(/does not model these wrangler sections: mtls_certificates/);
    });

    it("deploys: refuses without a readable wrangler config", async () => {
        expect.assertions(2);

        const { errors, logger } = capturingLogger();
        const result = await runCloudCommand({
            argument: ["deploy"],
            bundlePath: "b",
            cwd: "/x",
            deps: deps({ readWrangler: () => undefined }),
            logger,
            project: "prj_1",
            scriptName: "app",
        });

        expect(result.code).toBe(1);
        expect(errors[0]).toMatch(/no readable wrangler config/);
    });

    it("deploys: uploads static assets from the directory relative to the wrangler file", async () => {
        expect.assertions(2);

        const root = mkdtempSync(join(tmpdir(), "lunora-cloud-deploy-"));

        try {
            mkdirSync(join(root, "app", "dist", "client"), { recursive: true });
            writeFileSync(join(root, "app", "dist", "client", "index.html"), "hi");

            const deployFn = vi.fn<CloudCommandDeps["deployFn"]>(async () => {
                return { status: "live" };
            });
            const { logger } = capturingLogger();

            const result = await runCloudCommand({
                argument: ["deploy"],
                bundlePath: "b",
                cwd: root,
                deps: deps({
                    deployFn,
                    readWrangler: () => {
                        return {
                            config: { assets: { binding: "ASSETS", directory: "./dist/client", not_found_handling: "404-page" }, name: "app" },
                            path: join(root, "app", "wrangler.jsonc"),
                        };
                    },
                }),
                logger,
                project: "prj_1",
            });

            expect(result.code).toBe(0);
            expect(deployFn.mock.calls[0]?.[0].assets).toStrictEqual({
                config: { not_found_handling: "404-page" },
                files: [{ content: "aGk=", path: "/index.html" }],
            });
        } finally {
            rmSync(root, { force: true, recursive: true });
        }
    });

    it("deploy --out carries root _headers and _redirects in the asset config and says so", async () => {
        expect.assertions(3);

        const root = mkdtempSync(join(tmpdir(), "lunora-cloud-deploy-"));

        try {
            mkdirSync(join(root, "dist"), { recursive: true });
            writeFileSync(join(root, "dist", "index.html"), "hi");
            writeFileSync(join(root, "dist", "_headers"), "/assets/*\n  Cache-Control: immutable\n");
            writeFileSync(join(root, "dist", "_redirects"), "/old /new 301\n");

            let written = "";
            const { infos, logger } = capturingLogger();

            const result = await runCloudCommand({
                argument: ["deploy"],
                bundlePath: "b",
                cwd: root,
                deps: deps({
                    env: {},
                    readWrangler: () => {
                        return { config: { assets: { binding: "ASSETS", directory: "./dist" }, name: "app" }, path: join(root, "wrangler.jsonc") };
                    },
                    writeDeployBody: (_path, content) => {
                        written = content;

                        return Promise.resolve();
                    },
                }),
                logger,
                out: "release.json",
            });

            expect(result.code).toBe(0);
            expect((JSON.parse(written) as { assets: unknown }).assets).toStrictEqual({
                config: { _headers: "/assets/*\n  Cache-Control: immutable\n", _redirects: "/old /new 301\n" },
                files: [{ content: "aGk=", path: "/index.html" }],
            });
            expect(infos).toContain("cloud deploy: _headers and _redirects ride in the asset config, not as files — the asset layer applies their rules");
        } finally {
            rmSync(root, { force: true, recursive: true });
        }
    });

    it("deploys: an assets binding whose directory is missing tells the user to build first", async () => {
        expect.assertions(3);

        const deployFn = vi.fn<CloudCommandDeps["deployFn"]>();
        const { errors, logger } = capturingLogger();
        const root = mkdtempSync(join(tmpdir(), "lunora-cloud-deploy-"));

        try {
            const result = await runCloudCommand({
                argument: ["deploy"],
                bundlePath: "b",
                cwd: root,
                deps: deps({
                    deployFn,
                    readWrangler: () => {
                        return { config: { assets: { binding: "ASSETS", directory: "dist" }, name: "app" }, path: join(root, "wrangler.jsonc") };
                    },
                }),
                logger,
                project: "prj_1",
            });

            expect(result.code).toBe(1);
            expect(deployFn).not.toHaveBeenCalled();
            expect(errors[0]).toMatch(/does not exist — build the app first/);
        } finally {
            rmSync(root, { force: true, recursive: true });
        }
    });

    it("deploys: non-live terminal status is a failure exit", async () => {
        expect.assertions(1);

        const { logger } = capturingLogger();
        const result = await runCloudCommand({
            argument: ["deploy"],
            bundlePath: "b",
            cwd: "/x",
            deps: deps({
                deployFn: async () => {
                    return { status: "failed" };
                },
            }),
            logger,
            project: "prj_1",
        });

        expect(result).toStrictEqual({ code: 1, outcome: "failed" });
    });

    it("deploys: requires project and bundle", async () => {
        expect.assertions(4);

        const { errors, logger } = capturingLogger();

        await expect(runCloudCommand({ argument: ["deploy"], cwd: "/x", deps: deps(), logger, bundlePath: "b" })).resolves.toMatchObject({ code: 1 });
        await expect(runCloudCommand({ argument: ["deploy"], cwd: "/x", deps: deps(), logger, project: "prj_1" })).resolves.toMatchObject({ code: 1 });
        expect(errors.some((error) => /project/.test(error))).toBe(true);
        expect(errors.some((error) => /bundle/.test(error))).toBe(true);
    });

    it("deploys: rejects an invalid --kind", async () => {
        expect.assertions(2);

        const { errors, logger } = capturingLogger();
        const result = await runCloudCommand({ argument: ["deploy"], bundlePath: "b", cwd: "/x", deps: deps(), kind: "staging", logger, project: "prj_1" });

        expect(result.code).toBe(1);
        expect(errors[0]).toMatch(/invalid --kind/);
    });

    it("rolls back with confirmation and reports the now-serving script", async () => {
        expect.assertions(3);

        const { logger, successes } = capturingLogger();
        const rollbackFn = vi.fn<CloudCommandDeps["rollbackFn"]>(async () => {
            return { scriptName: "app-v2", version: 2 };
        });

        const result = await runCloudCommand({ argument: ["rollback", "dep_1"], cwd: "/x", deps: deps({ rollbackFn }), logger, org: "org_1", yes: true });

        expect(result).toStrictEqual({ code: 0, outcome: "app-v2" });
        expect(rollbackFn).toHaveBeenCalledWith({ apiUrl: "https://cloud", deployKey: "dk_secret", deploymentId: "dep_1", organizationId: "org_1" });
        expect(successes[0]).toMatch(/app-v2 \(v2\)/);
    });

    it("rollback requires an id, an org, and --yes", async () => {
        expect.assertions(3);

        const { logger } = capturingLogger();

        await expect(runCloudCommand({ argument: ["rollback"], cwd: "/x", deps: deps(), logger, org: "o", yes: true })).resolves.toMatchObject({ code: 1 });
        await expect(runCloudCommand({ argument: ["rollback", "dep_1"], cwd: "/x", deps: deps(), logger, yes: true })).resolves.toMatchObject({ code: 1 });
        await expect(runCloudCommand({ argument: ["rollback", "dep_1"], cwd: "/x", deps: deps(), logger, org: "o" })).resolves.toMatchObject({ code: 1 });
    });

    it("eject writes the four files into ./eject", async () => {
        expect.assertions(4);

        const written: { content: ReadableStream<Uint8Array> | string; directory: string; name: string }[] = [];
        const { logger } = capturingLogger();

        const result = await runCloudCommand({
            argument: ["eject", "dep_1"],
            cwd: "/x",
            deps: deps({
                writeEjectFile: (directory, name, content) => {
                    written.push({ content, directory, name });

                    return Promise.resolve();
                },
            }),
            logger,
        });

        expect(result.code).toBe(0);
        expect(written.map((file) => file.name)).toStrictEqual(["export.ndjson", "wrangler.jsonc", "alchemy.run.ts", "README.md"]);
        expect(written[0]?.directory).toBe("/x/eject");
        // The BYO config is named after the deployment's own script, not the cwd.
        expect(written[1]?.content).toContain('"name": "acme-v3"');
    });

    it("eject honours --out", async () => {
        expect.assertions(1);

        const written: string[] = [];
        const { logger } = capturingLogger();

        await runCloudCommand({
            argument: ["eject", "dep_1"],
            cwd: "/x",
            deps: deps({
                writeEjectFile: (directory) => {
                    written.push(directory);

                    return Promise.resolve();
                },
            }),
            out: "backup",
            logger,
        });

        expect(written[0]).toBe("/x/backup");
    });

    it("eject derives the config from the project's own wrangler config", async () => {
        expect.assertions(2);

        const written = new Map<string, string>();
        const { logger } = capturingLogger();

        await runCloudCommand({
            argument: ["eject", "dep_1"],
            cwd: "/x",
            deps: deps({
                writeEjectFile: async (_directory, name, content) => {
                    written.set(name, typeof content === "string" ? content : await new Response(content).text());
                },
            }),
            logger,
        });

        // The fixture's DO binding and cron, not a hard-coded template.
        expect(JSON.parse(written.get("wrangler.jsonc") ?? "")).toMatchObject({
            durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
            triggers: { crons: ["0 0 * * *"] },
        });
        // eslint-disable-next-line no-secrets/no-secrets -- emitted Alchemy source, not a credential
        expect(written.get("alchemy.run.ts")).toContain(`SHARD: Cloudflare.Workers.DurableObject("SHARD", { className: "ShardDO" }),`);
    });

    it("eject fails before calling the control plane when there is no wrangler config", async () => {
        expect.assertions(3);

        const ejectFn = vi.fn<CloudCommandDeps["ejectFn"]>();
        const { errors, logger } = capturingLogger();
        const result = await runCloudCommand({ argument: ["eject", "dep_1"], cwd: "/x", deps: deps({ ejectFn, readWrangler: () => undefined }), logger });

        expect(result.code).toBe(1);
        expect(errors[0]).toMatch(/no readable wrangler config/);
        expect(ejectFn).not.toHaveBeenCalled();
    });

    it("eject requires a deployment id", async () => {
        expect.assertions(2);

        const { errors, logger } = capturingLogger();
        const result = await runCloudCommand({ argument: ["eject"], cwd: "/x", deps: deps(), logger });

        expect(result.code).toBe(1);
        expect(errors[0]).toMatch(/requires a deployment id/);
    });

    it("eject streams the snapshot to disk, and leaves no file when it arrives cut short", async () => {
        expect.assertions(4);

        const directory = mkdtempSync(join(tmpdir(), "lunora-eject-"));
        const snapshotOf = (body: string) => async () => {
            return {
                projectSlug: "acme",
                scriptName: "acme-v3",
                snapshot: new Response(body).body as ReadableStream<Uint8Array>,
                url: "https://acme.lunora.app",
            };
        };
        // The real writer: every dep but it is faked.
        const faked = deps();

        delete faked.writeEjectFile;

        try {
            const { logger } = capturingLogger();
            const cut = await runCloudCommand({
                argument: ["eject", "dep_1"],
                cwd: directory,
                deps: { ...faked, ejectFn: snapshotOf('{"table":"users"}\n') },
                logger,
            });

            expect(cut.code).toBe(1);
            expect(readdirSync(join(directory, "eject"))).toStrictEqual([]);

            const complete = '{"table":"users"}\n{"end":true,"rows":1}\n';
            const ok = await runCloudCommand({ argument: ["eject", "dep_1"], cwd: directory, deps: { ...faked, ejectFn: snapshotOf(complete) }, logger });

            expect(ok.code).toBe(0);
            expect(readFileSync(join(directory, "eject", "export.ndjson"), "utf8")).toBe(complete);
        } finally {
            rmSync(directory, { force: true, recursive: true });
        }
    });

    /**
     * A half-written eject directory reads as a backup and is not one, so a failed
     * export must leave nothing behind rather than the files it managed first.
     */
    it("eject writes nothing when the control plane refuses", async () => {
        expect.assertions(3);

        const written: string[] = [];
        const { errors, logger } = capturingLogger();

        const result = await runCloudCommand({
            argument: ["eject", "dep_1"],
            cwd: "/x",
            deps: deps({
                ejectFn: () => Promise.reject(new Error("eject failed (404)")),
                writeEjectFile: (_directory, name) => {
                    written.push(name);

                    return Promise.resolve();
                },
            }),
            logger,
        });

        expect(result.code).toBe(1);
        expect(written).toStrictEqual([]);
        expect(errors[0]).toMatch(/eject failed \(404\)/);
    });
});

/** A deploy whose control plane streams `events` as NDJSON, through the real client. */
const streamingDeploy = (events: object[]): Partial<CloudCommandDeps> =>
    deps({
        deployFn: async (options, onEvent) =>
            deployToCloud(
                {
                    ...options,
                    fetch: async () => new Response(events.map((event) => JSON.stringify(event)).join("\n"), { status: 200 }),
                },
                onEvent,
            ),
    });

describe("lunora cloud terminal output", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("prints plain deploy events as the control plane sent them", async () => {
        expect.assertions(2);

        const { errors, infos, logger } = capturingLogger();

        await runCloudCommand({
            argument: ["deploy"],
            bundlePath: "b",
            cwd: "/x",
            deps: streamingDeploy([{ phase: "uploading" }, { event: "provisioned" }, { error: "quota close" }, { done: true, status: "live" }]),
            logger,
            project: "prj_1",
        });

        expect(infos).toStrictEqual(expect.arrayContaining(["  uploading", "  provisioned"]));
        expect(errors).toStrictEqual(["  quota close"]);
    });

    it("strips terminal control sequences from deploy events and the final status", async () => {
        expect.assertions(3);

        const { errors, infos, logger } = capturingLogger();

        await runCloudCommand({
            argument: ["deploy"],
            bundlePath: "b",
            cwd: "/x",
            deps: streamingDeploy([
                { phase: "upload\u001B]0;owned\u0007ing\u001B[2J" },
                { event: "provi\u009B31msioned" },
                { error: "bad\u001B[8m\u202Ehidden" },
                { done: true, status: "fail\u001B[1Aed" },
            ]),
            logger,
            project: "prj_1",
        });

        expect(infos).toStrictEqual(expect.arrayContaining(["  upload]0;owneding[2J", "  provi31msioned"]));
        expect(errors).toStrictEqual(["  bad[8mhidden", "cloud deploy: ended fail[1Aed"]);
        expect([...infos, ...errors].filter((line) => TERMINAL_CONTROL.test(line))).toStrictEqual([]);
    });

    it("strips terminal control sequences from the rollback answer", async () => {
        expect.assertions(1);

        const { logger, successes } = capturingLogger();

        await runCloudCommand({
            argument: ["rollback", "dep_1"],
            cwd: "/x",
            deps: deps({
                rollbackFn: async () => {
                    return { scriptName: "app\u001B]0;owned\u0007-v2", version: 2 };
                },
            }),
            logger,
            org: "org_1",
            yes: true,
        });

        expect(successes).toStrictEqual(["cloud rollback: now serving app]0;owned-v2 (v2)"]);
    });

    it("keeps a deploy error's escape sequence off the real terminal stream", async () => {
        expect.assertions(2);

        const written: string[] = [];
        const capture = (chunk: unknown): boolean => written.push(String(chunk)) > 0;

        vi.spyOn(process.stdout, "write").mockImplementation(capture);
        vi.spyOn(process.stderr, "write").mockImplementation(capture);

        await runCloudCommand({
            argument: ["deploy"],
            bundlePath: "b",
            cwd: "/x",
            deps: streamingDeploy([{ error: "bad\u001B[8mhidden" }, { done: true, status: "failed" }]),
            logger: createLogger(),
            project: "prj_1",
        });

        vi.restoreAllMocks();

        // The reporter colours its own output, so the check is for the payload, next to the text it rode in on.
        expect(written.some((chunk) => chunk.includes("bad[8mhidden"))).toBe(true);
        expect(written.some((chunk) => chunk.includes("\u001B[8m"))).toBe(false);
    });
});

/**
 * The deploy key goes out as a bearer, so it gets the admin commands' transport rule: https, or cleartext only to
 * this machine. The check runs before any client call, so a refused URL never sees the key.
 */
describe("lunora cloud deploy-key transport", () => {
    const allCalled = (): {
        called: string[];
        over: Partial<CloudCommandDeps>;
    } => {
        const called: string[] = [];

        return {
            called,
            over: {
                deployFn: async (options) => {
                    called.push(options.apiUrl);

                    return { status: "live" };
                },
                ejectFn: async (options) => {
                    called.push(options.apiUrl);

                    return {
                        projectSlug: "acme",
                        scriptName: "acme-v3",
                        snapshot: new Response("").body as ReadableStream<Uint8Array>,
                        url: "https://acme.lunora.app",
                    };
                },
                rollbackFn: async (options) => {
                    called.push(options.apiUrl);

                    return { scriptName: "app-v2", version: 2 };
                },
            },
        };
    };

    const attempt = async (
        subcommand: "deploy" | "eject" | "rollback",
        url: string,
        source: "env" | "flag",
    ): Promise<{ called: string[]; code: number; errors: string[] }> => {
        const { called, over } = allCalled();
        const { errors, logger } = capturingLogger();
        const env = source === "env" ? { LUNORA_CLOUD_URL: url, LUNORA_DEPLOY_KEY: "dk_secret" } : { LUNORA_DEPLOY_KEY: "dk_secret" };
        const result = await runCloudCommand({
            argument: subcommand === "deploy" ? ["deploy"] : [subcommand, "dep_1"],
            bundlePath: "b",
            cwd: "/x",
            deps: deps({ ...over, env }),
            logger,
            org: "org_1",
            project: "prj_1",
            url: source === "flag" ? url : undefined,
            yes: true,
        });

        return { called, code: result.code, errors };
    };

    it.each(["deploy", "eject", "rollback"] as const)("%s refuses a cleartext non-loopback URL before sending the key", async (subcommand) => {
        expect.assertions(6);

        for (const source of ["env", "flag"] as const) {
            // eslint-disable-next-line no-await-in-loop -- each source is checked in turn against fresh stubs
            const { called, code, errors } = await attempt(subcommand, "http://cloud.example", source);

            expect(called).toHaveLength(0);
            expect(code).toBe(1);
            expect(errors.join("\n")).toContain("https");
        }
    });

    it.each(["deploy", "eject", "rollback"] as const)("%s sends the key to an https URL", async (subcommand) => {
        expect.assertions(1);

        const { called } = await attempt(subcommand, "https://cloud.example", "env");

        expect(called).toStrictEqual(["https://cloud.example"]);
    });

    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- cleartext to this machine is the case that must keep working
    it.each(["http://localhost:8788", "http://127.0.0.1:8788", "http://[::1]:8788"])("deploy sends the key in cleartext to this machine (%s)", async (url) => {
        expect.assertions(1);

        const { called } = await attempt("deploy", url, "flag");

        expect(called).toStrictEqual([url]);
    });

    it("refuses an API URL that does not parse", async () => {
        expect.assertions(2);

        const { called, code } = await attempt("deploy", "not a url", "flag");

        expect(called).toHaveLength(0);
        expect(code).toBe(1);
    });
});
