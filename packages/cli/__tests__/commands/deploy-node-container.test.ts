import type { ChildProcess } from "node:child_process";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { BUN_IMAGE, NODE_IMAGE } from "../../src/commands/deploy/container-runtimes";
import { runDeployCommand } from "../../src/commands/deploy/handler";
import { NODE_DEPLOY_DIRECTORY } from "../../src/commands/deploy/node-container";
import type { DeployCommandOptions } from "../../src/commands/deploy/types";
import type { Logger } from "../../src/util/logger";
import type { SpawnDescriptor, Spawner } from "../../src/util/spawn";
import { defaultSpawner } from "../../src/util/spawn";

/** This package's node_modules: the fixture links it so `@lunora/*` and esbuild resolve to the workspace copies. */
const PACKAGE_NODE_MODULES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "node_modules");

/** The `better-sqlite3` the workspace's platform-node runs on, linked into the artifact in place of the image's `npm install`. */
const BETTER_SQLITE3 = dirname(createRequire(join(PACKAGE_NODE_MODULES, "@lunora", "platform-node", "package.json")).resolve("better-sqlite3/package.json"));

/** Give a built server the one package its image installs. Bun's needs none: a leftover import then fails here as it would there. */
const linkNativeModule = (artifact: string): void => {
    if (process.versions["bun"] === undefined) {
        mkdirSync(join(artifact, "node_modules"));
        symlinkSync(BETTER_SQLITE3, join(artifact, "node_modules", "better-sqlite3"), "dir");
    }
};

/** Values that must never reach a generated file, though the deploy runs with them in its environment and `.dev.vars`. */
const SECRET_VALUES = { SESSION_SECRET: "session-value-7f3a91", STRIPE_KEY: "sk_test_value_4c2e88" };

/** The runtime this suite runs on, which is the one it has to run the generated server on. */
const RUNTIME = process.versions["bun"] === undefined ? "node" : "bun";

/** A server run on the shared deploy: the server reads every one, so an absent one changes what the test sees. */
const RUN_ENV = { SESSION_SECRET: "session-at-runtime" };

/** A whole run waits on a held request or a shutdown milestone; a broken shutdown fails here rather than hanging. */
const SERVER_TEST_TIMEOUT = 30_000;

const recordingLogger = (): { logger: Logger; warnings: string[] } => {
    const warnings: string[] = [];

    return {
        logger: {
            error: () => {},
            info: () => {},
            success: () => {},
            warn: (message) => {
                warnings.push(message);
            },
        },
        warnings,
    };
};

/**
 * Stands in for `npm install --package-lock-only`, which resolves from the registry: a lockfile derived from the manifest
 * alone, so the suite needs no network. The local-only Docker test runs the real npm.
 */
const fakeNpm =
    (calls: SpawnDescriptor[] = []): Spawner =>
    async (descriptor) => {
        calls.push(descriptor);

        if (descriptor.command === "npm" && descriptor.args.includes("--package-lock-only") && descriptor.cwd !== undefined) {
            const manifest = JSON.parse(readFileSync(join(descriptor.cwd, "package.json"), "utf8")) as { dependencies: Record<string, string>; name: string };
            const packages = Object.fromEntries(Object.entries(manifest.dependencies).map(([name, version]) => [`node_modules/${name}`, { version }]));

            writeFileSync(
                join(descriptor.cwd, "package-lock.json"),
                `${JSON.stringify({ lockfileVersion: 3, name: manifest.name, packages: { "": { dependencies: manifest.dependencies, name: manifest.name }, ...packages }, requires: true }, undefined, 2)}\n`,
                "utf8",
            );
        }

        return { code: 0 };
    };

/** The `ws` the workspace's platform-node runs on, linked into a fixture whose worker imports it directly. */
const WS_PACKAGE = dirname(createRequire(join(PACKAGE_NODE_MODULES, "@lunora", "platform-node", "package.json")).resolve("ws/package.json"));

interface FixtureOptions {
    /** Extra packages the fixture's node_modules carries, by name, beside everything this package installs. */
    extraModules?: Record<string, string>;
    /** `lunora({ schemaDir })` in a parsed-only vite.config.ts, and the directory the functions live in. */
    schemaDir?: string;
    /** Merged over the fixture's wrangler config. */
    wrangler?: Record<string, unknown>;
}

const WORKER_SOURCE = (schemaDir: string): string => `import { writeFileSync } from "node:fs";

import { createWorker } from "@lunora/runtime";

import { createShardDO } from "../${schemaDir}/_generated/shard.js";

export const ShardDO = createShardDO();

let worker: ReturnType<typeof createWorker> | undefined;

interface Context {
    waitUntil: (promise: Promise<unknown>) => void;
}

const held = async (url: string | null): Promise<string> => (await fetch(String(url))).text();

export default {
    async fetch(request: Request, env: Record<string, unknown> & { SHARD: never }, ctx: Context): Promise<Response> {
        const url = new URL(request.url);

        // Fixture-only probes for the generated server's runtime behaviour.
        switch (url.pathname) {
            case "/__fixture/env":
                return Response.json({ flags: env.FLAGS, limit: env.LIMIT });
            case "/__fixture/bindings":
                return Response.json({
                    admin: env.LUNORA_ADMIN_TOKEN ?? null,
                    hostSecret: env.AWS_SECRET_ACCESS_KEY ?? null,
                    path: "PATH" in env,
                    session: env.SESSION_SECRET ?? null,
                    stripe: typeof (env.STRIPE_KEY as { get?: unknown } | undefined)?.get,
                });
            case "/__fixture/background-fail":
                ctx.waitUntil(Promise.reject(new Error("background boom", { cause: new Error("root cause of the boom") })));

                return new Response("accepted");
            case "/__fixture/unhandled":
                void Promise.reject(new Error("unhandled boom", { cause: new Error("deep cause") }));

                return new Response("accepted");
            case "/__fixture/background-fail-late":
                // Fails only once released, which the test does while the server is draining.
                ctx.waitUntil(
                    held(url.searchParams.get("hold")).then(() => {
                        throw new Error("late background boom");
                    }),
                );

                return new Response("accepted");
            case "/__fixture/slow":
                return new Response(await held(url.searchParams.get("hold")));
            case "/__fixture/slow-then-reject": {
                const text = await held(url.searchParams.get("hold"));

                // A fatal error raised while the server is already shutting down.
                void Promise.reject(new Error("late failure during shutdown"));

                return new Response(text);
            }
            case "/__fixture/nested":
                // Background work that registers more background work while it runs.
                ctx.waitUntil(
                    Promise.resolve().then(() => {
                        ctx.waitUntil(held(url.searchParams.get("hold")).then((text) => writeFileSync(String(url.searchParams.get("marker")), text)));
                    }),
                );

                return new Response("accepted");
            default:
                worker ??= createWorker({ shardDO: env.SHARD });

                return worker.fetch(request, env, ctx as never);
        }
    },
};
`;

/** The fixture's node_modules: this package's own, plus any extras by name (a scoped name replaces just that package). */
const linkModules = (root: string, extraModules: Record<string, string> | undefined): void => {
    if (extraModules === undefined) {
        symlinkSync(PACKAGE_NODE_MODULES, join(root, "node_modules"), "dir");

        return;
    }

    // A directory of links rather than one link, so the extras sit beside this package's own modules without touching them.
    mkdirSync(join(root, "node_modules"));

    const scopes = new Set(Object.keys(extraModules).flatMap((name) => (name.startsWith("@") ? [name.split("/")[0] ?? ""] : [])));

    for (const entry of readdirSync(PACKAGE_NODE_MODULES)) {
        if (scopes.has(entry)) {
            // A scope with an override is a directory of links too, so one package in it can be replaced.
            mkdirSync(join(root, "node_modules", entry));

            for (const scoped of readdirSync(join(PACKAGE_NODE_MODULES, entry)).filter((name) => extraModules[`${entry}/${name}`] === undefined)) {
                symlinkSync(join(PACKAGE_NODE_MODULES, entry, scoped), join(root, "node_modules", entry, scoped));
            }
        } else {
            symlinkSync(join(PACKAGE_NODE_MODULES, entry), join(root, "node_modules", entry));
        }
    }

    for (const [name, path] of Object.entries(extraModules)) {
        symlinkSync(path, join(root, "node_modules", name), "dir");
    }
};

const writeFixture = (root: string, options: FixtureOptions = {}): void => {
    const schemaDir = options.schemaDir ?? "lunora";

    mkdirSync(join(root, schemaDir));
    mkdirSync(join(root, "src"));
    linkModules(root, options.extraModules);
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: "node-container-app", private: true, type: "module" }), "utf8");
    writeFileSync(join(root, "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");
    writeFileSync(
        join(root, ".dev.vars"),
        Object.entries(SECRET_VALUES)
            .map(([name, value]) => `${name}=${value}\n`)
            .join(""),
        "utf8",
    );

    if (options.schemaDir !== undefined) {
        writeFileSync(
            join(root, "vite.config.ts"),
            `import { lunora } from "@lunora/vite";\n\nexport default { plugins: [lunora({ schemaDir: ${JSON.stringify(options.schemaDir)} })] };\n`,
            "utf8",
        );
    }

    writeFileSync(
        join(root, "wrangler.jsonc"),
        JSON.stringify({
            compatibility_date: "2026-10-01",
            durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
            main: "src/worker.ts",
            migrations: [{ new_sqlite_classes: ["ShardDO"], tag: "v1" }],
            name: "node-container-app",
            secrets: { required: ["SESSION_SECRET"] },
            secrets_store_secrets: [{ binding: "STRIPE_KEY", secret_name: "stripe", store_id: "store" }],
            vars: { FLAGS: { enabled: true }, LIMIT: 3 },
            ...options.wrangler,
        }),
        "utf8",
    );
    writeFileSync(
        join(root, schemaDir, "schema.ts"),
        `import { defineSchema, defineTable, v } from "@lunora/server";\n\nexport default defineSchema({ notes: defineTable({ text: v.string() }) });\n`,
        "utf8",
    );
    writeFileSync(
        join(root, schemaDir, "notes.ts"),
        `import { mutation, query, v } from "./_generated/server.js";

export const greeting = query.query(async (): Promise<string> => "from the container");

export const all = query.query(async ({ ctx }) => ctx.db.query("notes").take(10));

export const add = mutation.input({ text: v.string() }).mutation(async ({ args, ctx }) => ctx.db.insert("notes", { text: args.text }));
`,
        "utf8",
    );
    writeFileSync(join(root, "src", "worker.ts"), WORKER_SOURCE(schemaDir), "utf8");
};

const newWorkdir = (): string => realpathSync(mkdtempSync(join(tmpdir(), "lunora-cli-node-deploy-")));

const deploy = async (cwd: string, options: Partial<DeployCommandOptions> = {}): ReturnType<typeof runDeployCommand> => {
    const { logger } = recordingLogger();

    return runDeployCommand({ cwd, interactive: false, logger, spawner: fakeNpm(), target: "node", ...options });
};

const callFunction = async (origin: string, functionPath: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    const response = await fetch(`${origin}/_lunora/rpc`, {
        body: JSON.stringify({ args, functionPath }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });

    return response.json();
};

/**
 * A preload that makes the runtime's HTTP server stop as usual and then report `failure` (an argument list), or nothing at all.
 * The two runtimes' servers have nothing in common to patch.
 */
const faultyListener = (failure: string | undefined): string => {
    if (RUNTIME === "node") {
        const report = failure === undefined ? "" : `callback?.${failure};`;

        return `import { Server } from "node:http";
const close = Server.prototype.close;
Server.prototype.close = function (callback) {
    close.call(this);
    ${report}
    return this;
};
`;
    }

    const report = failure === undefined ? "" : `if (force) reject${failure};`;

    return `const serve = Bun.serve;
Bun.serve = (options) => {
    const server = serve(options);
    const stop = server.stop.bind(server);
    server.stop = (force) => {
        void stop(force);
        return new Promise((_resolve, reject) => {
            ${report}
        });
    };
    return server;
};
`;
};

/** A running `server.mjs`, with milestones on its output. None of them is a timer. */
interface ServerRun {
    child: ChildProcess;
    exited: Promise<number | null>;
    /** The origin from the listening line, or a rejection when the process exits first. */
    listening: Promise<string>;
    stderr: () => string;
    stdout: () => string;
    /** Resolves once `text` appears on stderr; rejects when the process exits first. */
    waitForStderr: (text: string) => Promise<void>;
    /** Resolves once `text` appears on stdout; rejects when the process exits first. */
    waitForStdout: (text: string) => Promise<void>;
}

/**
 * A port nothing listens on right now. The server refuses PORT=0, so each run gets a real one; found synchronously, by a child
 * that binds port 0 and prints what it was given, so startServer stays synchronous.
 */
const freePort = (): string =>
    spawnSync(
        process.execPath,
        ["-e", "const s = require('node:net').createServer().listen(0, () => { process.stdout.write(String(s.address().port)); s.close(); });"],
        {
            encoding: "utf8",
        },
    ).stdout;

const startServer = (artifact: string, dataDirectory: string, env: Record<string, string> = RUN_ENV, nodeArguments: string[] = []): ServerRun => {
    const child = spawn(process.execPath, [...nodeArguments, "server.mjs"], {
        cwd: artifact,
        env: { LUNORA_DATA_DIR: dataDirectory, PATH: process.env.PATH, PORT: freePort(), ...env },
        stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const watchers: { reject: (error: Error) => void; resolve: () => void; stream: "stderr" | "stdout"; text: string }[] = [];

    const settleWatchers = (): void => {
        for (const watcher of watchers.filter((candidate) => (candidate.stream === "stdout" ? stdout : stderr).includes(candidate.text))) {
            watchers.splice(watchers.indexOf(watcher), 1);
            watcher.resolve();
        }
    };

    child.stdout?.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
        settleWatchers();
    });
    child.stderr?.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
        settleWatchers();
    });

    const exited = new Promise<number | null>((resolve) => {
        child.once("exit", (code) => {
            for (const watcher of watchers.splice(0)) {
                watcher.reject(new Error(`server.mjs exited with ${String(code)} before printing "${watcher.text}":\n${stderr}`));
            }

            resolve(code);
        });
    });

    const waitFor =
        (stream: "stderr" | "stdout") =>
        async (text: string): Promise<void> =>
            new Promise<void>((resolve, reject) => {
                watchers.push({ reject, resolve, stream, text });
                settleWatchers();
            });
    const waitForStdout = waitFor("stdout");

    const listening = waitForStdout("lunora: listening on ").then(() => /lunora: listening on (\S+)/u.exec(stdout)?.[1] ?? "");

    // A test that expects an early exit never awaits this one.
    listening.catch(() => undefined);

    return { child, exited, listening, stderr: () => stderr, stdout: () => stdout, waitForStderr: waitFor("stderr"), waitForStdout };
};

/** Starts a server that is expected to refuse, and reports how it ended and what it said. */
const startRefused = async (...options: Parameters<typeof startServer>): Promise<{ outcome: string; stderr: string }> => {
    const run = startServer(...options);
    const outcome = await Promise.race([run.listening.then(() => "listening"), run.exited.then((code) => `exit ${String(code)}`)]);

    run.child.kill("SIGKILL");
    await run.exited;

    return { outcome, stderr: run.stderr() };
};

/** A local origin that holds each request until the test releases it: work "in flight" for exactly as long as the test needs. */
const holdServer = async (): Promise<{ arrived: Promise<void>; close: () => Promise<void>; release: (body: string) => void; url: string }> => {
    let arrive: () => void = () => {};
    let release: (body: string) => void = () => {};
    const arrived = new Promise<void>((resolve) => {
        arrive = resolve;
    });
    const released = new Promise<string>((resolve) => {
        release = resolve;
    });
    const server: Server = createServer((_request, response) => {
        arrive();
        const answer = async (): Promise<void> => {
            response.end(await released);
        };

        answer().catch(() => undefined);
    });

    await new Promise<void>((resolve) => {
        server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;

    return {
        arrived,
        close: async () =>
            new Promise<void>((resolve) => {
                server.closeAllConnections();
                server.close(() => {
                    resolve();
                });
            }),
        release,
        url: `http://127.0.0.1:${String(port)}/`,
    };
};

const dockerAvailable = (): boolean => {
    try {
        // eslint-disable-next-line sonarjs/no-os-command-from-path -- the engine resolves from PATH; fixed args, no shell
        return spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0;
    } catch {
        return false;
    }
};

describe("lunora deploy --target node", () => {
    describe("the generated server", () => {
        let workdir: string;
        let artifact: string;
        let result: Awaited<ReturnType<typeof runDeployCommand>>;
        let runs: number;

        /** A data directory of its own per run, so no run reads another's shards. */
        const dataDirectory = (): string => {
            runs += 1;

            return join(workdir, `data-${String(runs)}`);
        };

        beforeAll(async () => {
            runs = 0;
            workdir = newWorkdir();
            writeFixture(workdir);

            const savedEnv: Record<string, string | undefined> = {};

            // The deploy runs with the secret values in its own environment too: none may reach a generated file.
            for (const [name, value] of Object.entries(SECRET_VALUES)) {
                savedEnv[name] = process.env[name];
                process.env[name] = value;
            }

            try {
                result = await deploy(workdir, { runtime: RUNTIME });
            } finally {
                for (const [name, value] of Object.entries(savedEnv)) {
                    if (value === undefined) {
                        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- restoring the variable this suite set
                        delete process.env[name];
                    } else {
                        process.env[name] = value;
                    }
                }
            }

            artifact = join(workdir, NODE_DEPLOY_DIRECTORY);

            if (result.code === 0) {
                linkNativeModule(artifact);
            }
        }, SERVER_TEST_TIMEOUT);

        afterAll(() => {
            rmSync(workdir, { force: true, recursive: true });
        });

        it("writes the context, and the server serves a query and a write", async () => {
            expect.assertions(4);
            expect(result).toMatchObject({ code: 0, container: { directory: artifact } });
            expect(
                readdirSync(artifact)
                    .filter((file) => file !== "node_modules")
                    .toSorted((left, right) => left.localeCompare(right)),
            ).toStrictEqual([".dockerignore", "Dockerfile", ...(RUNTIME === "node" ? ["package-lock.json"] : []), "package.json", "README.md", "server.mjs"]);

            const data = dataDirectory();
            const run = startServer(artifact, data);

            try {
                const origin = await run.listening;

                await expect(callFunction(origin, "notes:greeting")).resolves.toStrictEqual({ result: "from the container" });
                // A write lands in the shard's SQLite under LUNORA_DATA_DIR, so the request reached a real ShardDO.
                await expect(callFunction(origin, "notes:add", { text: "hello" })).resolves.toStrictEqual({ result: expect.any(String) });
            } finally {
                run.child.kill("SIGTERM");
                await run.exited;
            }
        });

        // Against the built platform-node, not its source: a build that splits the listener from the upgrades it completes serves every
        // request and no socket.
        it("pushes a write to a live subscriber over its WebSocket", async () => {
            expect.assertions(2);

            const run = startServer(artifact, dataDirectory());

            try {
                const origin = await run.listening;
                const socket = new WebSocket(`${origin.replace("http", "ws")}/_lunora/ws`);
                const frames: string[] = [];
                const subscribed = Promise.withResolvers<undefined>();
                const pushed = Promise.withResolvers<undefined>();

                socket.addEventListener("message", (event) => {
                    const frame = JSON.parse(String(event.data)) as { data?: { text: string }[]; type: string };

                    if (frame.type !== "data") {
                        return;
                    }

                    frames.push((frame.data ?? []).map((note) => note.text).join(","));
                    (frames.length === 1 ? subscribed : pushed).resolve(undefined);
                });
                socket.addEventListener("open", () => {
                    socket.send(JSON.stringify({ caps: [], clientId: "test", id: "connect", type: "connect" }));
                    socket.send(JSON.stringify({ id: "sub_1", query: { args: {}, functionPath: "notes:all", table: "notes:all" }, type: "subscribe" }));
                });
                socket.addEventListener("error", () => {
                    subscribed.reject(new Error("the WebSocket handshake failed"));
                });

                await subscribed.promise;

                await expect(callFunction(origin, "notes:add", { text: "live" })).resolves.toStrictEqual({ result: expect.any(String) });

                await pushed.promise;

                expect(frames).toStrictEqual(["", "live"]);

                socket.close();
            } finally {
                run.child.kill("SIGTERM");
                await run.exited;
            }
        });

        it.runIf(RUNTIME === "node")("pins the base image by digest, runs as the non-root node user and hands it the /data volume", () => {
            expect.assertions(4);

            const buildFile = readFileSync(join(artifact, "Dockerfile"), "utf8");

            expect(NODE_IMAGE).toMatch(/^node:\d+\.\d+\.\d+-bookworm-slim@sha256:[\da-f]{64}$/u);
            expect(buildFile.match(/^FROM .*/gmu)).toStrictEqual([`FROM ${NODE_IMAGE} AS build`, `FROM ${NODE_IMAGE}`]);
            // The chown must come before USER and VOLUME: a change to a declared volume after VOLUME is discarded.
            expect(buildFile.indexOf("chown node:node /data")).toBeLessThan(buildFile.indexOf("USER node"));
            expect(buildFile.indexOf("USER node")).toBeLessThan(buildFile.indexOf('VOLUME ["/data"]'));
        });

        it("force-closes the shards after its drain, so a close handler that never settles cannot keep a database open", () => {
            expect.assertions(3);

            const bundle = readFileSync(join(artifact, "server.mjs"), "utf8");

            expect(bundle).toContain("registry.close({ force: true })");
            expect(bundle).toContain("platform?.close({ force: true })");
            // Each close its own step, so one that throws cannot skip the ones after it.
            expect(bundle).toContain('step("closing the platform"');
        });

        it("sends only what the Dockerfile copies to a builder", () => {
            expect.assertions(1);

            const rules = readFileSync(join(artifact, ".dockerignore"), "utf8")
                .split("\n")
                .filter((line) => line !== "" && !line.startsWith("#"));

            expect(rules).toStrictEqual(["*", ...(RUNTIME === "node" ? ["!package-lock.json"] : []), "!package.json", "!server.mjs"]);
        });

        it("names the secrets in the README but bakes no secret value into any generated file", () => {
            expect.assertions(7);

            const files = readdirSync(artifact).filter((file) => file !== "node_modules");
            const contents = files.map((file) => readFileSync(join(artifact, file), "utf8")).join("\n");
            const readme = readFileSync(join(artifact, "README.md"), "utf8");

            expect(readme).toContain("`STRIPE_KEY`");
            expect(readme).toContain("`SESSION_SECRET`");
            // Truthful about what is bundled: secrets by name only, vars by value.
            expect(readme).toContain("No secret value is written into `server.mjs`");
            expect(readme).toContain("values are bundled into `server.mjs` as defaults");
            // Honest about the boundary: env holds declared names only, but process.env is readable to anything in the process.
            expect(readme).toContain("No other variable is passed through `env`");
            expect(readme).toContain(
                "`process.env` stays readable to the app and every\ndependency in this process, so inject only the variables the app needs",
            );
            expect(Object.values(SECRET_VALUES).filter((value) => contents.includes(value))).toStrictEqual([]);
        });

        it("hands the worker structured wrangler vars as Cloudflare does, not their JSON text", async () => {
            expect.assertions(1);

            const run = startServer(artifact, dataDirectory());

            try {
                const origin = await run.listening;
                const response = await fetch(`${origin}/__fixture/env`);

                await expect(response.json()).resolves.toStrictEqual({ flags: { enabled: true }, limit: 3 });
            } finally {
                run.child.kill("SIGTERM");
                await run.exited;
            }
        });

        it("hands the worker only declared names, keeping a host's other variables out of env", async () => {
            expect.assertions(1);

            const run = startServer(artifact, dataDirectory(), {
                ...RUN_ENV,
                // Injected by a container host for something else entirely; the app never declared it.
                AWS_SECRET_ACCESS_KEY: "host-credential-91c0",
                LUNORA_ADMIN_TOKEN: "admin-token",
                STRIPE_KEY: "sk_runtime",
            });

            try {
                const origin = await run.listening;
                const response = await fetch(`${origin}/__fixture/bindings`);

                await expect(response.json()).resolves.toStrictEqual({
                    admin: "admin-token",
                    hostSecret: null,
                    path: false,
                    session: "session-at-runtime",
                    stripe: "function",
                });
            } finally {
                run.child.kill("SIGTERM");
                await run.exited;
            }
        });

        it.each(["8s", "10_000", "", "-1", "2147483648"])(
            "refuses to start when LUNORA_SHUTDOWN_TIMEOUT_MS is %j, instead of skipping the drain",
            async (value) => {
                expect.assertions(2);

                const { outcome, stderr } = await startRefused(artifact, dataDirectory(), { ...RUN_ENV, LUNORA_SHUTDOWN_TIMEOUT_MS: value });

                expect(outcome).toBe("exit 1");
                expect(stderr).toContain(
                    `LUNORA_SHUTDOWN_TIMEOUT_MS must be a whole number of milliseconds from 0 to 2147483647, such as 8000, and it is ${JSON.stringify(value)}`,
                );
            },
        );

        it.each(["not-a-port-7Qx", "0", "80.5", "65536"])("refuses to start when PORT is %j, instead of listening somewhere else", async (value) => {
            expect.assertions(3);

            const { outcome, stderr } = await startRefused(artifact, dataDirectory(), { ...RUN_ENV, PORT: value });

            expect(outcome).toBe("exit 1");
            expect(stderr).toContain("PORT is not a whole number from 1 to 65535 (such as 8787)");
            // Never the value itself, which may be a secret.
            expect(stderr).not.toContain(value);
        });

        it.each(["0", "-1", "1.5", "many", "9007199254740993"])("refuses to start when LUNORA_MAX_OPEN_SHARDS is %j", async (value) => {
            expect.assertions(2);

            const { outcome, stderr } = await startRefused(artifact, dataDirectory(), { ...RUN_ENV, LUNORA_MAX_OPEN_SHARDS: value });

            expect(outcome).toBe("exit 1");
            expect(stderr).toContain(`LUNORA_MAX_OPEN_SHARDS must be a whole number of shards from 1 (the default is 256), and it is ${JSON.stringify(value)}`);
        });

        it.each(["1", ""])("serves with LUNORA_MAX_OPEN_SHARDS set to %j", async (value) => {
            expect.assertions(1);

            const run = startServer(artifact, dataDirectory(), { ...RUN_ENV, LUNORA_MAX_OPEN_SHARDS: value });

            try {
                const origin = await run.listening;

                await expect(callFunction(origin, "notes:greeting")).resolves.toStrictEqual({ result: "from the container" });
            } finally {
                run.child.kill("SIGTERM");
                await run.exited;
            }
        });

        it("documents LUNORA_MAX_OPEN_SHARDS in the README", () => {
            expect.assertions(2);

            const readme = readFileSync(join(artifact, "README.md"), "utf8");

            expect(readme).toContain("| `LUNORA_MAX_OPEN_SHARDS` | no |");
            expect(readme).toContain("Once a Durable Object binding has more than `LUNORA_MAX_OPEN_SHARDS` shard databases open (default 256)");
        });

        it("refuses a LUNORA_THREADS it cannot read, before it opens a database", async () => {
            expect.assertions(3);

            const data = dataDirectory();
            const { outcome, stderr } = await startRefused(artifact, data, { ...RUN_ENV, LUNORA_THREADS: "many" });

            expect(outcome).toBe("exit 1");
            expect(stderr).toContain('LUNORA_THREADS must be a whole number of threads from 1 to 999, or auto, and it is "many"');
            expect(existsSync(data)).toBe(false);
        });

        it.skipIf(process.platform === "linux")("refuses more than one thread where threads cannot share the port", async () => {
            expect.assertions(2);

            const { outcome, stderr } = await startRefused(artifact, dataDirectory(), { ...RUN_ENV, LUNORA_THREADS: "2" });

            expect(outcome).toBe("exit 1");
            expect(stderr).toContain("threads share the port on Linux only");
        });

        it.runIf(process.platform === "linux")(
            "spreads its shards over threads: a write reaches subscribers in any of them, and all of them stop cleanly",
            async () => {
                expect.assertions(6);

                // An app of its own, whose shards anyone may name: the shared one refuses that.
                const open = newWorkdir();
                const worker = join(open, "src", "worker.ts");

                writeFixture(open);
                writeFileSync(
                    worker,
                    readFileSync(worker, "utf8").replace(
                        "createWorker({ shardDO: env.SHARD })",
                        "createWorker({ allowUnauthenticatedShardAccess: true, shardDO: env.SHARD })",
                    ),
                    "utf8",
                );
                await deploy(open, { allowOpenShards: true, runtime: RUNTIME });

                const server = join(open, NODE_DEPLOY_DIRECTORY);

                linkNativeModule(server);

                const data = join(open, "data");
                const run = startServer(server, data, { ...RUN_ENV, LUNORA_THREADS: "3" });
                const origin = await run.listening;
                const second = await startRefused(server, data, { ...RUN_ENV, LUNORA_THREADS: "3", PORT: new URL(origin).port });

                expect(second).toMatchObject({ outcome: "exit 1", stderr: expect.stringContaining("is in use") as string });

                const shards = Array.from({ length: 12 }, (_, index) => `shard-${String(index)}`);
                const add = async (shardKey: string): Promise<number> => {
                    // Not kept alive, so each request is a new connection, which the system can hand to any thread.
                    const response = await fetch(`${origin}/_lunora/rpc`, {
                        body: JSON.stringify({ args: { text: shardKey }, functionPath: "notes:add", shardKey }),
                        headers: { connection: "close", "content-type": "application/json" },
                        method: "POST",
                    });

                    return response.status;
                };
                const subscribe = async (shardKey: string): Promise<{ pushed: Promise<string>; socket: WebSocket }> => {
                    const socket = new WebSocket(`${origin.replace("http", "ws")}/_lunora/ws?shard=${shardKey}`);
                    const subscribed = Promise.withResolvers<undefined>();
                    const pushed = Promise.withResolvers<string>();
                    let results = 0;

                    socket.addEventListener("message", (event) => {
                        const frame = JSON.parse(String(event.data)) as { data?: { text: string }[]; type: string };

                        if (frame.type === "data") {
                            results += 1;

                            if (results === 1) {
                                subscribed.resolve(undefined);
                            } else {
                                pushed.resolve((frame.data ?? []).map((note) => note.text).join(","));
                            }
                        }
                    });
                    socket.addEventListener("open", () => {
                        socket.send(JSON.stringify({ caps: [], clientId: shardKey, id: "connect", type: "connect" }));
                        socket.send(JSON.stringify({ id: "sub_1", query: { args: {}, functionPath: "notes:all", table: "notes:all" }, type: "subscribe" }));
                    });
                    socket.addEventListener("error", () => {
                        subscribed.reject(new Error("the WebSocket handshake failed"));
                    });

                    await subscribed.promise;

                    return { pushed: pushed.promise, socket };
                };

                // Three each, so nearly every shard has a subscriber connected to a thread that does not hold it.
                const subscriptions = await Promise.all(shards.flatMap((shard) => [shard, shard, shard]).map(async (shard) => subscribe(shard)));

                await expect(Promise.all(shards.map(async (shard) => add(shard)))).resolves.toStrictEqual(shards.map(() => 200));
                await expect(Promise.all(subscriptions.map(async ({ pushed }) => pushed))).resolves.toStrictEqual(
                    shards.flatMap((shard) => [shard, shard, shard]),
                );

                run.child.kill("SIGTERM");

                await expect(run.exited).resolves.toBe(0);
                expect(run.stdout().match(/lunora: listening on/gu)).toHaveLength(1);
                // SQLite removes a database's WAL when its last connection closes, so none is left by a thread that was cut off.
                expect(readdirSync(join(data, "SHARD")).filter((file) => file.endsWith("-wal"))).toStrictEqual([]);

                rmSync(open, { force: true, recursive: true });
            },
            SERVER_TEST_TIMEOUT,
        );

        it("documents LUNORA_THREADS in the README", () => {
            expect.assertions(2);

            const readme = readFileSync(join(artifact, "README.md"), "utf8");

            expect(readme).toContain("| `LUNORA_THREADS` | no |");
            expect(readme).toContain("## Threads");
        });

        it("treats an empty PORT as unset and listens on 8787, not on a random port", async () => {
            expect.assertions(2);

            // Holds 8787 so the server's attempt is observable without depending on the port being free. Another process
            // already holding it gives the same outcome.
            const blocker = createNetServer();

            await new Promise<void>((resolve) => {
                blocker.once("error", () => {
                    resolve();
                });
                blocker.listen(8787, "127.0.0.1", () => {
                    resolve();
                });
            });

            try {
                const run = startServer(artifact, dataDirectory(), { ...RUN_ENV, HOST: "127.0.0.1", PORT: "" });
                const outcome = await Promise.race([run.listening.then(() => "listening"), run.exited.then(() => "exited")]);

                run.child.kill("SIGKILL");
                await run.exited;

                expect(outcome).toBe("exited");
                expect(run.stderr()).toMatch(/127\.0\.0\.1:8787|Is port 8787 in use/u);
            } finally {
                await new Promise<void>((resolve) => {
                    blocker.close(() => {
                        resolve();
                    });
                });
            }
        });

        it("refuses to start when a shard directory is a symlink out of the data volume", async () => {
            expect.assertions(2);

            const data = dataDirectory();
            const outside = mkdtempSync(join(tmpdir(), "lunora-outside-volume-"));

            try {
                mkdirSync(data, { recursive: true });
                // Lexically inside the volume, really outside it: the shard files would land where the volume does not keep them.
                symlinkSync(outside, join(data, "SHARD"), "dir");

                const { outcome, stderr } = await startRefused(artifact, data);

                expect(outcome).not.toBe("listening");
                expect(stderr).toContain('Durable Object binding "SHARD" would store shards outside');
            } finally {
                rmSync(outside, { force: true, recursive: true });
            }
        });

        it("refuses to start without a secrets.required variable, naming it", async () => {
            expect.assertions(2);

            const { outcome, stderr } = await startRefused(artifact, dataDirectory(), {});

            expect(outcome).toBe("exit 1");
            expect(stderr).toContain("SESSION_SECRET");
        });

        it("logs the public URL's origin only, never userinfo or a query token from LUNORA_ORIGIN_URL", async () => {
            expect.assertions(2);

            // Userinfo and a query token, set field by field: neither may reach the log.
            const publicUrl = new URL("https://app.example/base?token=abc123");

            publicUrl.username = "operator";
            publicUrl.password = "hunter2";

            const run = startServer(artifact, dataDirectory(), { ...RUN_ENV, HOST: "127.0.0.1", LUNORA_ORIGIN_URL: publicUrl.href });

            try {
                await run.listening;

                expect(run.stdout()).toContain("(public URL https://app.example)");
                expect(run.stdout()).not.toMatch(/hunter2|abc123|operator/u);
            } finally {
                run.child.kill("SIGTERM");
                await run.exited;
            }
        });

        it("re-arms persisted alarms before listening and drains its registries together", () => {
            expect.assertions(2);

            const bundle = readFileSync(join(artifact, "server.mjs"), "utf8");

            expect(bundle).toContain("platform?.rearmPersistedAlarms();");
            expect(bundle).toContain("threads.drain([...platform === void 0 ? [] : [platform], ...registries], remaining())");
        });

        it("prints the public URL alongside the bind address", async () => {
            expect.assertions(1);

            const run = startServer(artifact, dataDirectory(), { ...RUN_ENV, HOST: "127.0.0.1", LUNORA_ORIGIN_URL: "https://app.example" });

            try {
                await run.listening;

                expect(run.stdout()).toMatch(/lunora: listening on http:\/\/127\.0\.0\.1:\d+ \(public URL https:\/\/app\.example\)/u);
            } finally {
                run.child.kill("SIGTERM");
                await run.exited;
            }
        });

        it(
            "logs a failed waitUntil with its stack and cause when it fails, and a failure before shutdown keeps the exit clean",
            async () => {
                expect.assertions(5);

                const run = startServer(artifact, dataDirectory());
                const origin = await run.listening;

                await expect(fetch(`${origin}/__fixture/background-fail`).then(async (response) => response.text())).resolves.toBe("accepted");

                // Logged as it happens, long before any shutdown.
                await run.waitForStderr("root cause of the boom");
                run.child.kill("SIGTERM");

                // That failure belongs to its own moment; it says nothing about whether this shutdown is clean.
                await expect(run.exited).resolves.toBe(0);
                expect(run.stderr()).toContain("lunora: work handed to waitUntil failed");
                expect(run.stderr()).toMatch(/error: background boom\n\s+at /iu);
                expect(run.stderr()).toContain("root cause of the boom");
            },
            SERVER_TEST_TIMEOUT,
        );

        it(
            "exits 1 when waitUntil work the shutdown is draining fails",
            async () => {
                expect.assertions(2);

                const hold = await holdServer();
                const run = startServer(artifact, dataDirectory());

                try {
                    const origin = await run.listening;

                    await fetch(`${origin}/__fixture/background-fail-late?hold=${encodeURIComponent(hold.url)}`);
                    await hold.arrived;
                    run.child.kill("SIGTERM");
                    await run.waitForStdout("lunora: shutting down");
                    // Released only now, so the task fails while the shutdown waits for it.
                    hold.release("go");

                    await expect(run.exited).resolves.toBe(1);
                    expect(run.stderr()).toContain("late background boom");
                } finally {
                    run.child.kill("SIGKILL");
                    await hold.close();
                }
            },
            SERVER_TEST_TIMEOUT,
        );

        it(
            "logs an unhandled rejection with its cause, then shuts down with a failure code",
            async () => {
                expect.assertions(4);

                const run = startServer(artifact, dataDirectory());
                const origin = await run.listening;

                await fetch(`${origin}/__fixture/unhandled`);

                await expect(run.exited).resolves.toBe(1);
                expect(run.stderr()).toContain("lunora: unhandled rejection");
                expect(run.stderr()).toMatch(/error: unhandled boom\n\s+at /iu);
                expect(run.stderr()).toContain("deep cause");
            },
            SERVER_TEST_TIMEOUT,
        );

        it(
            "lets a request in flight at SIGTERM finish, then exits cleanly",
            async () => {
                expect.assertions(3);

                const hold = await holdServer();
                const run = startServer(artifact, dataDirectory());

                try {
                    const origin = await run.listening;
                    const response = fetch(`${origin}/__fixture/slow?hold=${encodeURIComponent(hold.url)}`).then(async (reply) => {
                        return {
                            body: await reply.text(),
                            status: reply.status,
                        };
                    });

                    await hold.arrived;
                    run.child.kill("SIGTERM");
                    // The signal has been handled and the server is draining; only now does the held request get its answer.
                    await run.waitForStdout("lunora: shutting down");
                    hold.release("held reply");

                    await expect(response).resolves.toStrictEqual({ body: "held reply", status: 200 });
                    await expect(run.exited).resolves.toBe(0);
                    expect(run.stdout()).toContain("lunora: stopped");
                } finally {
                    run.child.kill("SIGKILL");
                    await hold.close();
                }
            },
            SERVER_TEST_TIMEOUT,
        );

        it(
            "still drains and closes every database when an earlier shutdown step fails",
            async () => {
                expect.assertions(5);

                // Fault injection from outside the product: a preload makes the HTTP server's close report a failure.
                const preload = join(workdir, "failing-close.mjs");

                writeFileSync(preload, faultyListener(`(new Error("injected close failure"))`), "utf8");

                const data = dataDirectory();
                const run = startServer(artifact, data, RUN_ENV, ["--import", preload]);
                const origin = await run.listening;

                // A write opens the shard's database in WAL mode; only a clean close removes its -wal file.
                await expect(callFunction(origin, "notes:add", { text: "kept" })).resolves.toStrictEqual({ result: expect.any(String) });

                run.child.kill("SIGTERM");

                await expect(run.exited).resolves.toBe(1);
                expect(run.stderr()).toContain("lunora: closing the HTTP server failed during shutdown");
                expect(run.stdout()).toContain("lunora: stopped");
                expect(readdirSync(data, { recursive: true }).filter((file) => String(file).endsWith("-wal"))).toStrictEqual([]);
            },
            SERVER_TEST_TIMEOUT,
        );

        it(
            "exits non-zero when a fatal error arrives during a shutdown that began cleanly",
            async () => {
                expect.assertions(2);

                const hold = await holdServer();
                const run = startServer(artifact, dataDirectory());

                try {
                    const origin = await run.listening;

                    fetch(`${origin}/__fixture/slow-then-reject?hold=${encodeURIComponent(hold.url)}`).catch(() => undefined);
                    await hold.arrived;
                    run.child.kill("SIGTERM");
                    await run.waitForStdout("lunora: shutting down");
                    // Releasing the held request raises an unhandled rejection inside the running shutdown.
                    hold.release("released");

                    await expect(run.exited).resolves.toBe(1);
                    expect(run.stderr()).toContain("late failure during shutdown");
                } finally {
                    run.child.kill("SIGKILL");
                    await hold.close();
                }
            },
            SERVER_TEST_TIMEOUT,
        );

        it(
            "stops waiting at the shutdown deadline, naming the request it cut off",
            async () => {
                expect.assertions(2);

                const hold = await holdServer();
                const run = startServer(artifact, dataDirectory(), { ...RUN_ENV, LUNORA_SHUTDOWN_TIMEOUT_MS: "0" });

                try {
                    const origin = await run.listening;

                    // Never released: without a deadline this request would hold the shutdown open until a kill.
                    fetch(`${origin}/__fixture/slow?hold=${encodeURIComponent(hold.url)}`).catch(() => undefined);
                    await hold.arrived;
                    run.child.kill("SIGTERM");

                    await expect(run.exited).resolves.toBe(1);
                    expect(run.stderr()).toMatch(/drain deadline passed with 1 response\(s\) unfinished: GET \/__fixture\/slow/u);
                } finally {
                    run.child.kill("SIGKILL");
                    await hold.close();
                }
            },
            SERVER_TEST_TIMEOUT,
        );

        it(
            "exits non-zero and says where it stopped when the shutdown stalls on work nothing will settle",
            async () => {
                expect.assertions(2);

                // Fault injection from outside the product: the HTTP server's close never calls back, so the shutdown waits on
                // a promise with no I/O behind it and Node ends the process once the event loop runs empty.
                const preload = join(workdir, "stalled-close.mjs");

                writeFileSync(preload, faultyListener(undefined), "utf8");

                const run = startServer(artifact, dataDirectory(), RUN_ENV, ["--import", preload]);

                await run.listening;
                run.child.kill("SIGTERM");

                await expect(run.exited).resolves.toBe(1);
                expect(run.stderr()).toContain("lunora: the process exited before the shutdown finished, while closing the HTTP server");
            },
            SERVER_TEST_TIMEOUT,
        );

        it(
            "waits at SIGTERM for background work that a running waitUntil registered",
            async () => {
                expect.assertions(2);

                const hold = await holdServer();
                const run = startServer(artifact, dataDirectory());
                const marker = join(workdir, `nested-${String(runs)}`);

                try {
                    const origin = await run.listening;

                    await fetch(`${origin}/__fixture/nested?hold=${encodeURIComponent(hold.url)}&marker=${encodeURIComponent(marker)}`);
                    await hold.arrived;
                    run.child.kill("SIGTERM");
                    await run.waitForStdout("lunora: shutting down");
                    hold.release("nested work finished");

                    await expect(run.exited).resolves.toBe(0);
                    expect(readFileSync(marker, "utf8")).toBe("nested work finished");
                } finally {
                    run.child.kill("SIGKILL");
                    await hold.close();
                }
            },
            SERVER_TEST_TIMEOUT,
        );
    });

    describe("deploy-time checks", () => {
        let workdir: string;

        beforeEach(() => {
            workdir = newWorkdir();
        });

        afterEach(() => {
            rmSync(workdir, { force: true, recursive: true });
        });

        it.each<[string, Partial<DeployCommandOptions>]>([
            ["--migrate", { migrate: true }],
            ["--migrate-url", { migrateUrl: "https://app.example" }],
            ["--migrate-token", { migrateToken: "token" }],
            ["--migrate-yes", { migrateYes: true }],
            ["--migrate-allow-destructive", { migrateAllowDestructive: true }],
            ["--prebuilt", { skipCodegen: true }],
            ["--framework-build", { frameworkBuild: true }],
        ])("refuses %s before writing anything", async (flag, options) => {
            expect.assertions(3);

            writeFixture(workdir);

            const refused = await deploy(workdir, options);

            expect(refused).toMatchObject({ code: 2, error: expect.stringContaining(`${flag} does not apply to --target node`) });
            expect(existsSync(join(workdir, NODE_DEPLOY_DIRECTORY))).toBe(false);
            expect(existsSync(join(workdir, "lunora", "_generated"))).toBe(false);
        });

        it("accepts --no-framework-build, which asks for the framework-free bundle it already makes", async () => {
            expect.assertions(1);

            writeFixture(workdir);

            await expect(deploy(workdir, { frameworkBuild: false })).resolves.toMatchObject({ code: 0 });
        });

        it("writes a Bun context with --runtime bun: one bundle on Bun's own drivers, and nothing to install", async () => {
            expect.assertions(8);

            writeFixture(workdir);

            const artifact = join(workdir, NODE_DEPLOY_DIRECTORY);
            const calls: SpawnDescriptor[] = [];

            // A Node deploy first: its lockfile must not stay behind in the Bun context.
            await deploy(workdir);

            await expect(deploy(workdir, { runtime: "bun", spawner: fakeNpm(calls) })).resolves.toMatchObject({
                code: 0,
                container: { files: [".dockerignore", "Dockerfile", "package.json", "README.md", "server.mjs"] },
            });
            expect(existsSync(join(artifact, "package-lock.json"))).toBe(false);
            expect(calls.filter((call) => call.command === "npm")).toStrictEqual([]);

            const bundle = readFileSync(join(artifact, "server.mjs"), "utf8");
            const imported = [...bundle.matchAll(/^import [^;]* from "([^"]+)";$/gmu)].map((match) => match[1] ?? "");

            expect(imported).toStrictEqual(expect.arrayContaining(["bun", "bun:sqlite"]));
            expect(imported.filter((name) => name === "better-sqlite3" || name === "ws")).toStrictEqual([]);

            const buildFile = readFileSync(join(artifact, "Dockerfile"), "utf8");

            expect(buildFile.match(/^(?:FROM|USER|VOLUME|CMD) .*/gmu)).toStrictEqual([
                `FROM ${BUN_IMAGE}`,
                "USER bun",
                'VOLUME ["/data"]',
                // Without node_modules, Bun would fetch what the app only tries to load from the registry.
                'CMD ["bun", "--no-install", "server.mjs"]',
            ]);
            expect(BUN_IMAGE).toMatch(/^oven\/bun:\d+\.\d+\.\d+-slim@sha256:[\da-f]{64}$/u);
            expect(readFileSync(join(artifact, "README.md"), "utf8")).toContain("Without Docker: `bun --no-install server.mjs` here.");
        });

        it("refuses a --runtime it does not know, and one for a target that does not deploy as a container", async () => {
            expect.assertions(3);

            writeFixture(workdir);

            await expect(deploy(workdir, { runtime: "deno" })).resolves.toMatchObject({ code: 2, error: '--runtime takes node or bun, not "deno"' });
            await expect(deploy(workdir, { runtime: "bun", target: "cloudflare" })).resolves.toMatchObject({
                code: 2,
                error: expect.stringContaining("--runtime picks what runs the server"),
            });
            expect(existsSync(join(workdir, "lunora", "_generated"))).toBe(false);
        });

        it("refuses --runtime bun over a platform-node without Bun drivers, naming the upgrade", async () => {
            expect.assertions(1);

            const old = mkdtempSync(join(tmpdir(), "lunora-old-platform-node-"));

            try {
                writeFileSync(
                    join(old, "package.json"),
                    JSON.stringify({ exports: { "./package.json": "./package.json" }, name: "@lunora/platform-node", version: "0.1.0-alpha.5" }),
                    "utf8",
                );
                writeFixture(workdir, { extraModules: { "@lunora/platform-node": old } });

                await expect(deploy(workdir, { runtime: "bun" })).resolves.toMatchObject({
                    code: 1,
                    error: expect.stringContaining("--runtime bun needs an @lunora/platform-node with Bun drivers"),
                });
            } finally {
                rmSync(old, { force: true, recursive: true });
            }
        });

        it("refuses --image for a target that does not deploy as a container, instead of deploying it", async () => {
            expect.assertions(1);

            writeFixture(workdir);

            await expect(deploy(workdir, { image: "my-app", target: "cloudflare" })).resolves.toMatchObject({
                code: 2,
                error: expect.stringContaining("--image builds the container"),
            });
        });

        it.each<[string, Record<string, unknown>, (root: string) => void]>([
            ["a virtual entry composed by @lunora/vite", { main: "virtual:lunora/worker" }, () => {}],
            [
                "a framework adapter's output that src/worker.ts wraps",
                { main: ".svelte-kit/cloudflare/_worker.js" },
                (root) => {
                    mkdirSync(join(root, ".svelte-kit", "cloudflare"), { recursive: true });
                    writeFileSync(join(root, ".svelte-kit", "cloudflare", "_worker.js"), "export default {};\n", "utf8");
                },
            ],
        ])("refuses %s with a clear error before codegen", async (_shape, wrangler, setup) => {
            expect.assertions(3);

            writeFixture(workdir, { wrangler });
            setup(workdir);

            const refused = await deploy(workdir);

            expect(refused).toMatchObject({ code: 2, error: expect.stringContaining("does not run framework builds") });
            expect(existsSync(join(workdir, "lunora", "_generated"))).toBe(false);
            expect(existsSync(join(workdir, NODE_DEPLOY_DIRECTORY))).toBe(false);
        });

        it("refuses an entry that exports no Durable Object class, such as a framework adapter with no composed wrapper", async () => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler: { main: "adapter/_worker.js" } });
            // No composed src/worker.ts: the adapter is the whole entry, so only its missing exports can give it away.
            rmSync(join(workdir, "src", "worker.ts"));
            mkdirSync(join(workdir, "adapter"));
            writeFileSync(join(workdir, "adapter", "_worker.js"), `export default { fetch: () => new Response("adapter") };\n`, "utf8");

            await expect(deploy(workdir)).resolves.toMatchObject({
                code: 1,
                error: expect.stringContaining("adapter/_worker.js), and it does not export ShardDO"),
            });
            expect(existsSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"))).toBe(false);
        });

        it.each<[string, unknown]>([
            ["a string", { required: "API_KEY" }],
            ["a number", { required: 42 }],
            ["a list with a non-string entry", { required: ["API_KEY", 3] }],
            ["a list with an empty entry", { required: ["API_KEY", ""] }],
            ["a bare string in place of the object", "API_KEY"],
            ["misspelled as require", { require: ["API_KEY"] }],
            ["missing from the secrets object", {}],
            ["a name with a dash", { required: ["API-KEY"] }],
            ["a name starting with a digit", { required: ["1KEY"] }],
        ])("refuses secrets.required when it is %s, instead of dropping the names", async (_shape, secrets) => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler: { secrets } });

            await expect(deploy(workdir)).resolves.toMatchObject({
                code: 2,
                error: expect.stringContaining('in wrangler.jsonc: secrets must be { "required": [...] }'),
            });
            expect(existsSync(join(workdir, "lunora", "_generated"))).toBe(false);
        });

        it.each(["..", "a/b"])("refuses the Durable Object binding name %j, which would put shard files outside the data volume", async (name) => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler: { durable_objects: { bindings: [{ class_name: "ShardDO", name }] } } });

            await expect(deploy(workdir)).resolves.toMatchObject({
                code: 2,
                error: expect.stringContaining(`the binding ${JSON.stringify(name)} in wrangler.jsonc is not a valid binding name`),
            });
            expect(existsSync(join(workdir, "lunora", "_generated"))).toBe(false);
        });

        it("refuses an app that imports an optional ws add-on the project does not install, naming it", async () => {
            expect.assertions(2);

            writeFixture(workdir);
            writeFileSync(join(workdir, "src", "worker.ts"), `import "bufferutil";\n${readFileSync(join(workdir, "src", "worker.ts"), "utf8")}`, "utf8");

            await expect(deploy(workdir)).resolves.toMatchObject({
                code: 1,
                error: expect.stringContaining("it imports bufferutil, which this project does not install"),
            });
            expect(existsSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"))).toBe(false);
        });

        it("refuses an app that needs an optional ws add-on on Bun, installed or not, and allows one it can do without", async () => {
            expect.assertions(6);

            const addon = mkdtempSync(join(tmpdir(), "lunora-bufferutil-"));
            const refused = { code: 1, error: expect.stringContaining("it imports bufferutil, a native add-on the Bun image does not install") as string };

            try {
                writeFileSync(join(addon, "package.json"), JSON.stringify({ main: "index.js", name: "bufferutil", version: "4.0.9" }), "utf8");
                writeFileSync(join(addon, "index.js"), "module.exports = {};", "utf8");
                writeFixture(workdir, { extraModules: { bufferutil: addon, ws: WS_PACKAGE } });

                const file = join(workdir, "src", "worker.ts");
                const worker = readFileSync(file, "utf8");
                const deployWith = async (source: string) => {
                    writeFileSync(file, `${source}\n${worker}`, "utf8");

                    return deploy(workdir, { runtime: "bun" });
                };

                for (const source of ['import "bufferutil";', 'await import("bufferutil");', 'require("bufferutil");']) {
                    // eslint-disable-next-line no-await-in-loop -- each deploy writes the same directory
                    await expect(deployWith(source)).resolves.toMatchObject(refused);
                }

                expect(existsSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"))).toBe(false);

                // `ws` catches the failure of its own.
                await expect(deployWith('import "ws";')).resolves.toMatchObject({ code: 0 });

                rmSync(join(workdir, "node_modules", "bufferutil"));

                await expect(deployWith('import "bufferutil";')).resolves.toMatchObject(refused);
            } finally {
                rmSync(addon, { force: true, recursive: true });
            }
        });

        it("refuses an app that opens better-sqlite3 itself on Bun, whose image has no native module", async () => {
            expect.assertions(1);

            writeFixture(workdir, { extraModules: { "better-sqlite3": BETTER_SQLITE3 } });
            writeFileSync(join(workdir, "src", "worker.ts"), `import "better-sqlite3";\n${readFileSync(join(workdir, "src", "worker.ts"), "utf8")}`, "utf8");

            await expect(deploy(workdir, { runtime: "bun" })).resolves.toMatchObject({
                code: 1,
                error: expect.stringContaining("it imports better-sqlite3, a native add-on the Bun image does not install"),
            });
        });

        it("bundles an app for Bun whose wrangler alias puts a shim in place of a ws add-on", async () => {
            expect.assertions(1);

            writeFixture(workdir, { wrangler: { alias: { bufferutil: "./src/shim.ts" } } });
            writeFileSync(join(workdir, "src", "shim.ts"), "export const mask = () => undefined;\n", "utf8");
            writeFileSync(join(workdir, "src", "worker.ts"), `import "bufferutil";\n${readFileSync(join(workdir, "src", "worker.ts"), "utf8")}`, "utf8");

            await expect(deploy(workdir, { runtime: "bun" })).resolves.toMatchObject({ code: 0 });
        });

        it("serves an app that imports ws, whose optional add-ons it does not install", async () => {
            expect.assertions(2);

            writeFixture(workdir, { extraModules: { ws: WS_PACKAGE } });
            writeFileSync(
                join(workdir, "src", "worker.ts"),
                `import { WebSocket } from "ws";\n\nexport const webSocketClass = WebSocket.name;\n\n${readFileSync(join(workdir, "src", "worker.ts"), "utf8")}`,
                "utf8",
            );

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });

            const artifact = join(workdir, NODE_DEPLOY_DIRECTORY);

            mkdirSync(join(artifact, "node_modules"));
            symlinkSync(BETTER_SQLITE3, join(artifact, "node_modules", "better-sqlite3"), "dir");

            const run = startServer(artifact, join(workdir, "data"));

            try {
                const origin = await run.listening;

                await expect(callFunction(origin, "notes:greeting")).resolves.toStrictEqual({ result: "from the container" });
            } finally {
                run.child.kill("SIGTERM");
                await run.exited;
            }
        });

        /** The `mail` starter's wiring: a producer for the reserved `lunora-mail` queue, bound as MAIL_QUEUE. */
        const MAIL_PRODUCER = { queues: { producers: [{ binding: "MAIL_QUEUE", queue: "lunora-mail" }] } };

        it("gives an app that queues mail a durable mail queue in the data volume, bound to its producer and polled", async () => {
            expect.assertions(8);

            writeFixture(workdir, { wrangler: MAIL_PRODUCER });

            const deployed = await deploy(workdir);
            const bundle = readFileSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"), "utf8");
            const readme = readFileSync(join(workdir, NODE_DEPLOY_DIRECTORY, "README.md"), "utf8");

            // The queues section is composed now, so it is not reported unbound.
            expect(deployed).toMatchObject({ code: 0 });
            // esbuild renames a clashing `join` (join4) and prints 1000 as 1e3.
            expect(bundle).toMatch(/mail: \{ env, path: join\d*\(dataDirectory, "mail\.sqlite3"\) \}/u);
            expect(bundle).toMatch(/for \(const (\w+) of CONFIG\.mailQueues\) \{\s*setEnv\(\1, platform\.mail\.queue\);/u);
            expect(bundle).toMatch(/setInterval\(pollMail, 1e3\)/u);
            expect(bundle).toMatch(/"requiredEnv": \[[^\]]*"MAIL_FROM",\s*"RESEND_API_KEY"/u);
            expect(readme).toContain("queue producer is bound to a durable mail queue in `mail.sqlite3`");
            // A provider's outright refusal is acked, not parked: the README must not promise otherwise.
            expect(readme).toContain("is logged as `lunora.mail.send_refused` and dropped");
            expect(readme).not.toContain("never dropped");
        });

        it.each(["MAIL_FROM", "RESEND_API_KEY"])("refuses a lunora-mail producer bound as %s, which the mail host's setting would share", async (binding) => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler: { queues: { producers: [{ binding, queue: "lunora-mail" }] } } });

            // One name on env for two things: the queue would overwrite the sender or the key, or the other way round.
            await expect(deploy(workdir)).resolves.toMatchObject({
                code: 2,
                error: expect.stringContaining(`${binding} (the lunora-mail queue producers and the mail host's settings)`),
            });
            expect(existsSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"))).toBe(false);
        });

        it("names an app's lunora-mail consumer as unbound, since the mail host consumes that queue", async () => {
            expect.assertions(2);

            writeFixture(workdir, {
                wrangler: { queues: { consumers: [{ queue: "lunora-mail" }], producers: [{ binding: "MAIL_QUEUE", queue: "lunora-mail" }] } },
            });

            const { logger, warnings } = recordingLogger();

            await expect(deploy(workdir, { logger })).resolves.toMatchObject({
                code: 0,
            });
            // The worker's queue() handler for it never runs in the container: the deploy says so.
            expect(warnings.join("\n")).toContain("queues.consumers lunora-mail (the mail host consumes it; the worker's queue handler never runs for it)");
        });

        it("binds the platform mail queue under every producer binding that targets lunora-mail", async () => {
            expect.assertions(2);

            writeFixture(workdir, {
                wrangler: {
                    queues: {
                        producers: [
                            { binding: "MAIL_QUEUE", queue: "lunora-mail" },
                            { binding: "NOTIFY_MAIL", queue: "lunora-mail" },
                        ],
                    },
                },
            });

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });

            // Either name the app reads reaches the same durable queue, not just the first one declared.
            expect(readFileSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"), "utf8")).toMatch(/"mailQueues": \[\s*"MAIL_QUEUE",\s*"NOTIFY_MAIL"\s*\]/u);
        });

        it(
            "delivers a mail the app queues through the container server",
            async () => {
                expect.assertions(2);

                writeFixture(workdir, { extraModules: { "@lunora/mail": join(PACKAGE_NODE_MODULES, "..", "..", "mail") }, wrangler: MAIL_PRODUCER });
                writeFileSync(
                    join(workdir, "src", "worker.ts"),
                    `import type { QueueLike } from "@lunora/mail";
import { createMailerFromEnv } from "@lunora/mail";

${readFileSync(join(workdir, "src", "worker.ts"), "utf8").replace(
    "switch (url.pathname) {",
    `switch (url.pathname) {
            case "/__fixture/mail":
                await createMailerFromEnv(env, { queue: env.MAIL_QUEUE as unknown as QueueLike }).queue({ subject: "Welcome", text: "Hi", to: "ada@example.com" });

                return new Response("queued");`,
)}`,
                    "utf8",
                );
                // Resend's API answered in the server process, where @visulima/email's fetch goes: the transport's network edge.
                writeFileSync(
                    join(workdir, "fake-resend.mjs"),
                    `const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

    if (!url.startsWith("https://api.resend.com")) {
        return realFetch(input, init);
    }

    if (url.endsWith("/emails") && init?.method === "POST") {
        console.log("fake-resend: sent %s", JSON.parse(String(init.body)).subject);

        return Response.json({ id: "re_fake" });
    }

    return Response.json({ data: [] });
};
`,
                    "utf8",
                );

                await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });

                const artifact = join(workdir, NODE_DEPLOY_DIRECTORY);

                mkdirSync(join(artifact, "node_modules"));
                symlinkSync(BETTER_SQLITE3, join(artifact, "node_modules", "better-sqlite3"), "dir");

                const run = startServer(artifact, join(workdir, "data"), { ...RUN_ENV, MAIL_FROM: "Acme <noreply@acme.test>", RESEND_API_KEY: "re_test_key" }, [
                    "--import",
                    join(workdir, "fake-resend.mjs"),
                ]);

                try {
                    const origin = await run.listening;

                    await fetch(`${origin}/__fixture/mail`);
                    // The milestone is the provider receiving the send: the poll loop delivered what the app queued.
                    await run.waitForStdout("fake-resend: sent Welcome");

                    expect(run.stdout()).toContain("fake-resend: sent Welcome");
                } finally {
                    run.child.kill("SIGTERM");
                    await run.exited;
                }
            },
            SERVER_TEST_TIMEOUT,
        );

        it("writes a reproducible build context: a lockfile npm ci installs from, and the same bytes on every deploy", async () => {
            expect.assertions(5);

            writeFixture(workdir);

            const artifact = join(workdir, NODE_DEPLOY_DIRECTORY);
            const digests = (): Record<string, string> =>
                Object.fromEntries(
                    readdirSync(artifact)
                        .toSorted((left, right) => left.localeCompare(right))
                        .map((file) => [
                            file,
                            createHash("sha256")
                                .update(readFileSync(join(artifact, file)))
                                .digest("hex"),
                        ]),
                );
            const calls: SpawnDescriptor[] = [];

            await expect(deploy(workdir, { spawner: fakeNpm(calls) })).resolves.toMatchObject({ code: 0 });

            const first = digests();

            await deploy(workdir);

            expect(digests()).toStrictEqual(first);
            // The lockfile is resolved in the build context itself, from the manifest written there.
            expect(calls).toContainEqual(
                expect.objectContaining({ args: expect.arrayContaining(["install", "--package-lock-only"]), command: "npm", cwd: artifact }),
            );

            const buildFile = readFileSync(join(artifact, "Dockerfile"), "utf8");

            expect(buildFile).toContain("COPY package.json package-lock.json ./");
            expect(buildFile).toContain("RUN npm ci --omit=dev");
        });

        it("refuses to write a build context it cannot pin, when npm cannot write the lockfile", async () => {
            expect.assertions(1);

            writeFixture(workdir);

            await expect(
                deploy(workdir, {
                    spawner: async () => {
                        return { code: 1, stderr: "npm error network request failed" };
                    },
                }),
            ).resolves.toMatchObject({
                code: 1,
                error: expect.stringContaining("could not write one (exit 1: npm error network request failed)"),
            });
        });

        it.each([
            ["the state directory", ".lunora"],
            ["the bundle esbuild writes", join(NODE_DEPLOY_DIRECTORY, "server.mjs")],
        ])("refuses to write the build context through %s the checkout made a symlink", async (_label, linked) => {
            expect.assertions(3);

            writeFixture(workdir);

            const outside = mkdtempSync(join(tmpdir(), "lunora-node-outside-"));

            try {
                mkdirSync(dirname(join(workdir, linked)), { recursive: true });
                symlinkSync(linked === ".lunora" ? outside : join(outside, "server.mjs"), join(workdir, linked));

                await expect(deploy(workdir)).resolves.toMatchObject({ code: 1, error: expect.stringContaining("is a symlink") });
                expect(readdirSync(outside)).toStrictEqual([]);
                // Refused before the first context file, so no half-written context is left beside the link.
                expect(existsSync(join(workdir, NODE_DEPLOY_DIRECTORY, "package.json"))).toBe(false);
            } finally {
                rmSync(outside, { force: true, recursive: true });
            }
        });

        it.each<[string, Record<string, unknown>, string]>([
            ["a Hyperdrive entry with no binding", { hyperdrive: [{ id: "abc" }] }, "hyperdrive[0] in wrangler.jsonc has none"],
            ["a Hyperdrive binding that is not a string", { hyperdrive: [{ binding: 3, id: "abc" }] }, "hyperdrive[0] in wrangler.jsonc has 3"],
            [
                "a Hyperdrive section that is not a list",
                { hyperdrive: "HYPERDRIVE" },
                'reads hyperdrive in wrangler.jsonc as a list of bindings, and it is "HYPERDRIVE"',
            ],
            [
                "a Secrets Store entry with no binding",
                {
                    secrets_store_secrets: [
                        { binding: "STRIPE_KEY", secret_name: "stripe", store_id: "s" },
                        { secret_name: "other", store_id: "s" },
                    ],
                },
                "secrets_store_secrets[1] in wrangler.jsonc has none",
            ],
            [
                "a Durable Object entry with no class",
                { durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }, { name: "OTHER" }] } },
                "durable_objects.bindings[1] in wrangler.jsonc lacks one",
            ],
            [
                "a Durable Object entry that is not an object",
                { durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }, "OTHER"] } },
                "durable_objects.bindings[1] in wrangler.jsonc lacks one",
            ],
            ["vars that are not an object", { vars: "LIMIT=3" }, 'reads vars in wrangler.jsonc as an object of names and values, and it is "LIMIT=3"'],
            [
                "a var whose name is not an environment variable",
                { vars: { "API-URL": "x" } },
                'vars in wrangler.jsonc has "API-URL", which is not an environment variable name',
            ],
        ])("refuses %s, naming where, instead of dropping it", async (_shape, wrangler, where) => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler });

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 2, error: expect.stringContaining(where) });
            expect(existsSync(join(workdir, "lunora", "_generated"))).toBe(false);
        });

        it("delivers crons to the shard binding by its class, whatever it is named and wherever it is listed", async () => {
            expect.assertions(2);

            writeFixture(workdir, {
                wrangler: {
                    durable_objects: {
                        bindings: [
                            { class_name: "Chat", name: "CHAT" },
                            { class_name: "ShardDO", name: "MAIN" },
                        ],
                    },
                },
            });
            writeFileSync(
                join(workdir, "src", "worker.ts"),
                `${readFileSync(join(workdir, "src", "worker.ts"), "utf8")}\nexport class Chat {\n    fetch(): Response {\n        return new Response("chat");\n    }\n}\n`,
                "utf8",
            );

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });
            // The platform's registry, where crons and scheduled jobs land, is the ShardDO binding's, not the first one listed.
            expect(readFileSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"), "utf8")).toContain('PRIMARY_BINDING = "MAIN"');
        });

        it("names a createWorker crons handler, which only scheduled() would run and the container never calls", async () => {
            expect.assertions(2);

            writeFixture(workdir);

            const worker = join(workdir, "src", "worker.ts");

            writeFileSync(
                worker,
                readFileSync(worker, "utf8").replace(
                    "createWorker({ shardDO: env.SHARD })",
                    'createWorker({ crons: { "0 3 * * *": async () => {} }, shardDO: env.SHARD })',
                ),
                "utf8",
            );

            const { logger, warnings } = recordingLogger();

            await expect(deploy(workdir, { logger })).resolves.toMatchObject({
                code: 0,
            });
            expect(warnings.join("\n")).toContain('never calls the worker\'s scheduled() handler, so these schedules never run: crons "0 3 * * *"');
        });

        it("names a wrangler triggers.crons the server does not deliver, as for a hand-written scheduled()", async () => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler: { triggers: { crons: ["*/5 * * * *"] } } });

            const { logger, warnings } = recordingLogger();

            await expect(deploy(workdir, { logger })).resolves.toMatchObject({
                code: 0,
            });
            expect(warnings.join("\n")).toContain('these schedules never run: triggers.crons "*/5 * * * *"');
        });

        it("does not name a wrangler trigger the generated cron map delivers", async () => {
            expect.assertions(2);

            // A declared cron makes the generated app import @lunora/scheduler, which this package does not depend on.
            writeFixture(workdir, {
                extraModules: { "@lunora/scheduler": join(PACKAGE_NODE_MODULES, "..", "..", "scheduler") },
                wrangler: { triggers: { crons: ["0 4 * * *"] } },
            });
            writeFileSync(
                join(workdir, "package.json"),
                JSON.stringify({ dependencies: { "@lunora/scheduler": "*" }, name: "node-container-app", private: true, type: "module" }),
                "utf8",
            );
            writeFileSync(
                join(workdir, "lunora", "jobs.ts"),
                `import { internalMutation } from "./_generated/server.js";\n\nexport const tick = internalMutation.mutation(async () => null);\n`,
                "utf8",
            );
            writeFileSync(
                join(workdir, "lunora", "crons.ts"),
                `import { cronJobs } from "@lunora/server";\n\nimport { internal } from "./_generated/internal.js";\n\nconst crons = cronJobs();\n\ncrons.daily("tick", { hourUTC: 4, minuteUTC: 0 }, internal.jobs.tick, {});\n\nexport default crons;\n`,
                "utf8",
            );

            const { logger, warnings } = recordingLogger();

            await expect(deploy(workdir, { logger })).resolves.toMatchObject({
                code: 0,
            });
            expect(warnings.join("\n")).not.toContain("never run");
        });

        it("names a createWorker backupCron even when a declared cron job shares its expression", async () => {
            expect.assertions(2);

            // A declared cron makes the generated app import @lunora/scheduler, which this package does not depend on.
            writeFixture(workdir, { extraModules: { "@lunora/scheduler": join(PACKAGE_NODE_MODULES, "..", "..", "scheduler") } });
            writeFileSync(
                join(workdir, "package.json"),
                JSON.stringify({ dependencies: { "@lunora/scheduler": "*" }, name: "node-container-app", private: true, type: "module" }),
                "utf8",
            );
            // A declared job on the same schedule, which LUNORA_CRONS delivers: the backup on that schedule still never runs.
            writeFileSync(
                join(workdir, "lunora", "jobs.ts"),
                `import { internalMutation } from "./_generated/server.js";\n\nexport const tick = internalMutation.mutation(async () => null);\n`,
                "utf8",
            );
            writeFileSync(
                join(workdir, "lunora", "crons.ts"),
                `import { cronJobs } from "@lunora/server";\n\nimport { internal } from "./_generated/internal.js";\n\nconst crons = cronJobs();\n\ncrons.daily("tick", { hourUTC: 4, minuteUTC: 0 }, internal.jobs.tick, {});\n\nexport default crons;\n`,
                "utf8",
            );

            const worker = join(workdir, "src", "worker.ts");

            writeFileSync(
                worker,
                readFileSync(worker, "utf8").replace("createWorker({ shardDO: env.SHARD })", 'createWorker({ backupCron: "0 4 * * *", shardDO: env.SHARD })'),
                "utf8",
            );

            const { logger, warnings } = recordingLogger();

            await expect(deploy(workdir, { logger })).resolves.toMatchObject({
                code: 0,
            });
            expect(warnings.join("\n")).toContain('these schedules never run: backupCron "0 4 * * *"');
        });

        it("gives an app file whose name contains platform-node the ordinary missing-export message, not the upgrade advice", async () => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler: { main: "src/platform-node-worker.ts" } });
            // The app's own entry, which happens to be named after the package and exports no ShardDO.
            rmSync(join(workdir, "src", "worker.ts"));
            writeFileSync(join(workdir, "src", "platform-node-worker.ts"), `export default { fetch: () => new Response("app") };\n`, "utf8");

            const result = await deploy(workdir);

            expect(result).toMatchObject({ code: 1, error: expect.stringContaining("(src/platform-node-worker.ts), and it does not export ShardDO") });
            expect(result.error).not.toContain("predates");
        });

        it("refuses a project whose @lunora/platform-node predates the exports the server needs, naming them", async () => {
            expect.assertions(2);

            // A stand-in for an older release: the same exports, minus the bounded-drain and Durable Object ones this deploy needs.
            const oldPlatform = join(workdir, "old-platform-node");

            mkdirSync(oldPlatform);
            writeFileSync(
                join(oldPlatform, "package.json"),
                JSON.stringify({
                    exports: { ".": { import: "./index.mjs" }, "./package.json": "./package.json" },
                    name: "@lunora/platform-node",
                    type: "module",
                    version: "1.0.0-alpha.200",
                }),
                "utf8",
            );
            writeFileSync(
                join(oldPlatform, "index.mjs"),
                [
                    "bindShardSockets",
                    "createNodeHttpServer",
                    "createNodeHyperdrive",
                    "createNodePlatform",
                    "createNodeSecretBindings",
                    "createNodeShardNamespace",
                    "createNodeShardRegistry",
                    "createNodeShardState",
                ]
                    .map((name) => `export const ${name} = () => {};`)
                    .join("\n"),
                "utf8",
            );
            writeFixture(workdir, { extraModules: { "@lunora/platform-node": oldPlatform } });

            const deployed = await deploy(workdir);

            expect(deployed).toMatchObject({ code: 1, error: expect.stringContaining("this project installs 1.0.0-alpha.200, which predates them") });
            expect(deployed.error).toMatch(/exports [^(]*createNodeDurableObjectFactory/u);
        });

        it("refuses a name that is both a secrets.required entry and a secrets_store binding, which would replace the plain secret", async () => {
            expect.assertions(2);

            writeFixture(workdir, {
                wrangler: {
                    secrets: { required: ["SESSION_SECRET", "STRIPE_KEY"] },
                    secrets_store_secrets: [{ binding: "STRIPE_KEY", secret_name: "stripe", store_id: "store" }],
                },
            });

            await expect(deploy(workdir)).resolves.toMatchObject({
                code: 2,
                error: expect.stringContaining(
                    "declares STRIPE_KEY (secrets.required and secrets_store_secrets) more than once: one would silently replace the other",
                ),
            });
            expect(existsSync(join(workdir, "lunora", "_generated"))).toBe(false);
        });

        it("deploys a var whose value is null, embedding it as data, as wrangler takes JSON values", async () => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler: { vars: { LIMIT: 3, NOTHING: null } } });

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });
            expect(readFileSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"), "utf8")).toMatch(/"NOTHING": null/u);
        });

        it("refuses a var that shares a binding's name, naming both sources", async () => {
            expect.assertions(1);

            writeFixture(workdir, { wrangler: { vars: { LIMIT: 3, SHARD: "not a namespace" } } });

            await expect(deploy(workdir)).resolves.toMatchObject({
                code: 2,
                error: expect.stringContaining("declares SHARD (vars and durable_objects.bindings) more than once"),
            });
        });

        it("bundles with the worker's wrangler define and alias, as wrangler's own build does", async () => {
            expect.assertions(3);

            writeFixture(workdir, { wrangler: { alias: { "fixture-alias": "./src/aliased.ts" }, define: { __BUILD_ID__: '"build-42"' } } });
            writeFileSync(join(workdir, "src", "aliased.ts"), `export const aliasedMarker = "from-the-alias";\n`, "utf8");

            const worker = join(workdir, "src", "worker.ts");

            writeFileSync(
                worker,
                `import { aliasedMarker } from "fixture-alias";\n\ndeclare const __BUILD_ID__: string;\n\n${readFileSync(worker, "utf8").replace(
                    'case "/__fixture/env":',
                    'case "/__fixture/build":\n                return Response.json({ aliased: aliasedMarker, buildId: __BUILD_ID__ });\n            case "/__fixture/env":',
                )}`,
                "utf8",
            );

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });

            const bundle = readFileSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"), "utf8");

            expect(bundle).toContain('"build-42"');
            expect(bundle).toContain("from-the-alias");
        });

        it("compiles an app's JSX with its tsconfig jsxImportSource while a define is set", async () => {
            expect.assertions(3);

            const runtime = join(workdir, "vendor", "fixture-jsx");

            writeFixture(workdir, { extraModules: { "fixture-jsx": runtime }, wrangler: { define: { __BUILD_ID__: '"build-9"' } } });
            mkdirSync(runtime, { recursive: true });
            writeFileSync(
                join(runtime, "package.json"),
                JSON.stringify({ exports: { "./jsx-runtime": "./jsx-runtime.js" }, name: "fixture-jsx", type: "module" }),
                "utf8",
            );
            writeFileSync(join(runtime, "jsx-runtime.js"), `export const jsx = (type, props) => ({ props, runtime: "fixture-jsx-runtime", type });\n`, "utf8");
            writeFileSync(join(workdir, "tsconfig.json"), JSON.stringify({ compilerOptions: { jsx: "react-jsx", jsxImportSource: "fixture-jsx" } }), "utf8");
            writeFileSync(
                join(workdir, "src", "view.tsx"),
                `declare const __BUILD_ID__: string;\n\nexport const view = () => <main id={__BUILD_ID__} />;\n`,
                "utf8",
            );

            const worker = join(workdir, "src", "worker.ts");

            writeFileSync(
                worker,
                `import { view } from "./view";\n\n${readFileSync(worker, "utf8").replace(
                    'case "/__fixture/env":',
                    'case "/__fixture/view":\n                return Response.json(view());\n            case "/__fixture/env":',
                )}`,
                "utf8",
            );

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });

            const bundle = readFileSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"), "utf8");

            // The tsconfig's automatic runtime, as the build without a define uses, not React.createElement.
            expect(bundle).toContain("fixture-jsx-runtime");
            expect(bundle).toContain('"build-9"');
        });

        it("compiles JSX under a tsconfig jsx preserve while a define is set, as the bundle without one does", async () => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler: { define: { __BUILD_ID__: '"build-9"' } } });
            writeFileSync(join(workdir, "tsconfig.json"), JSON.stringify({ compilerOptions: { jsx: "preserve" } }), "utf8");
            writeFileSync(
                join(workdir, "src", "view.tsx"),
                `declare const __BUILD_ID__: string;\n\nexport const view = () => <main id={__BUILD_ID__} />;\n`,
                "utf8",
            );

            const worker = join(workdir, "src", "worker.ts");

            writeFileSync(
                worker,
                `import { view } from "./view";\n\n${readFileSync(worker, "utf8").replace(
                    'case "/__fixture/env":',
                    'case "/__fixture/view":\n                return Response.json(view());\n            case "/__fixture/env":',
                )}`,
                "utf8",
            );

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });

            // esbuild ignores a tsconfig preserve, so the app file reaches the bundle as JavaScript, never as raw JSX.
            expect(readFileSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"), "utf8")).toContain('React.createElement("main"');
        });

        it.each([
            ["vars", { vars: { WORKER_ENV: "development" } }],
            ["secrets.required", { secrets: { required: ["WORKER_ENV"] } }],
        ])("refuses WORKER_ENV declared in %s, which could turn production into development", async (source, wrangler) => {
            expect.assertions(1);

            writeFixture(workdir, { wrangler });

            await expect(deploy(workdir)).resolves.toMatchObject({
                code: 2,
                error: expect.stringContaining(`sets WORKER_ENV to production itself, and wrangler.jsonc also declares it in ${source}`),
            });
        });

        it("aliases a subpath to its own, longer alias key before the shorter one", async () => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler: { alias: { "fixture-pkg": "./src/pkg.ts", "fixture-pkg/special": "./src/special.ts" } } });
            writeFileSync(join(workdir, "src", "pkg.ts"), `export const marker = "from-the-package";\n`, "utf8");
            writeFileSync(join(workdir, "src", "special.ts"), `export const marker = "from-the-special-subpath";\n`, "utf8");

            const worker = join(workdir, "src", "worker.ts");

            writeFileSync(
                worker,
                `import { marker } from "fixture-pkg/special";\n\n${readFileSync(worker, "utf8").replace(
                    'case "/__fixture/env":',
                    'case "/__fixture/marker":\n                return new Response(marker);\n            case "/__fixture/env":',
                )}`,
                "utf8",
            );

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });
            expect(readFileSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"), "utf8")).toContain("from-the-special-subpath");
        });

        it("keeps a wrangler alias off the generated server's own imports", async () => {
            expect.assertions(2);

            // Aliases a package the generated server imports; on Cloudflare that import does not exist, so it must not move.
            writeFixture(workdir, { wrangler: { alias: { "@lunora/platform-node": "./src/not-the-platform.ts" } } });
            writeFileSync(join(workdir, "src", "not-the-platform.ts"), `export const notThePlatform = "aliased-platform-marker";\n`, "utf8");

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });
            expect(readFileSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"), "utf8")).not.toContain("aliased-platform-marker");
        });

        it("stops every extra registry's alarm timers before the shutdown drain, so none fires before the forced close", async () => {
            expect.assertions(2);

            writeFixture(workdir, {
                wrangler: {
                    durable_objects: {
                        bindings: [
                            { class_name: "ShardDO", name: "SHARD" },
                            { class_name: "ShardDO", name: "SECOND" },
                        ],
                    },
                },
            });

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });

            const server = readFileSync(join(workdir, NODE_DEPLOY_DIRECTORY, "server.mjs"), "utf8");
            // Searched from the step: the bundled platform-node has a suspendAlarms() call of its own, earlier in the file.
            const drainStep = server.indexOf('"draining shards"');
            const suspended = server.indexOf("registry.suspendAlarms()", drainStep);

            // Suspended inside the drain step, before the drain runs its first pass.
            expect(drainStep !== -1 && suspended !== -1 && suspended < server.indexOf("threads.drain([", drainStep)).toBe(true);
        });

        it("allows secrets.required to list a name twice, which puts one key on env", async () => {
            expect.assertions(1);

            writeFixture(workdir, { wrangler: { secrets: { required: ["SESSION_SECRET", "SESSION_SECRET"] } } });

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });
        });

        it("keeps a wrangler define of process.env to the worker, so the server still reads the real environment", async () => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler: { define: { "process.env": "{}" } } });

            const worker = join(workdir, "src", "worker.ts");

            writeFileSync(
                worker,
                readFileSync(worker, "utf8").replace(
                    'case "/__fixture/env":',
                    'case "/__fixture/process-env":\n                return Response.json({ keys: Object.keys(process.env).length });\n            case "/__fixture/env":',
                ),
                "utf8",
            );

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });

            const artifact = join(workdir, NODE_DEPLOY_DIRECTORY);

            mkdirSync(join(artifact, "node_modules"));
            symlinkSync(BETTER_SQLITE3, join(artifact, "node_modules", "better-sqlite3"), "dir");

            // The server's own check reads the real SESSION_SECRET and starts; the worker sees the defined, empty object.
            const run = startServer(artifact, join(workdir, "data"));

            try {
                const origin = await run.listening;

                await expect(fetch(`${origin}/__fixture/process-env`).then(async (response) => response.json())).resolves.toStrictEqual({ keys: 0 });
            } finally {
                run.child.kill("SIGTERM");
                await run.exited;
            }
        });

        it("refuses a Durable Object binding name repeated within its own list", async () => {
            expect.assertions(1);

            writeFixture(workdir, {
                wrangler: {
                    durable_objects: {
                        bindings: [
                            { class_name: "ShardDO", name: "SHARD" },
                            { class_name: "ShardDO", name: "SHARD" },
                        ],
                    },
                },
            });

            await expect(deploy(workdir)).resolves.toMatchObject({
                code: 2,
                error: expect.stringContaining("declares SHARD (durable_objects.bindings and durable_objects.bindings) more than once"),
            });
        });

        it("refuses a __proto__ key under vars, which parsing would turn into a prototype and lose", async () => {
            expect.assertions(1);

            writeFixture(workdir);

            // Written into the raw text: a JavaScript object literal cannot carry a __proto__ key into JSON.stringify.
            const config = join(workdir, "wrangler.jsonc");

            writeFileSync(config, readFileSync(config, "utf8").replace('"vars":{', '"vars":{"__proto__":{"polluted":true},'), "utf8");

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 2, error: expect.stringContaining("uses __proto__ as a key at vars.__proto__") });
        });

        it(
            "hands vars named constructor and prototype to the worker as strings, and checks an inherited secret name as set or not",
            async () => {
                expect.assertions(3);

                writeFixture(workdir, {
                    // `hasOwnProperty` is inherited too, and a secret rather than a var, so the two never collide.
                    wrangler: { secrets: { required: ["SESSION_SECRET", "hasOwnProperty"] }, vars: { constructor: "c", LIMIT: 3, prototype: "p" } },
                });

                const worker = join(workdir, "src", "worker.ts");

                writeFileSync(
                    worker,
                    readFileSync(worker, "utf8").replace(
                        'case "/__fixture/env":',
                        'case "/__fixture/reserved":\n                return Response.json({ constructor: Object.hasOwn(env, "constructor") ? env.constructor : null, prototype: Object.hasOwn(env, "prototype") ? env.prototype : null });\n            case "/__fixture/env":',
                    ),
                    "utf8",
                );

                await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });

                const artifact = join(workdir, NODE_DEPLOY_DIRECTORY);

                mkdirSync(join(artifact, "node_modules"));
                symlinkSync(BETTER_SQLITE3, join(artifact, "node_modules", "better-sqlite3"), "dir");

                // Unset, a secret named hasOwnProperty must read as missing, not as the function Object.prototype carries.
                const refused = startServer(artifact, join(workdir, "data-unset"));

                await refused.exited;

                expect(refused.stderr()).toContain("these required environment variables are not set: hasOwnProperty");

                const run = startServer(artifact, join(workdir, "data"), { ...RUN_ENV, constructor: "from-the-environment", hasOwnProperty: "set" });

                try {
                    const origin = await run.listening;
                    const response = await fetch(`${origin}/__fixture/reserved`);

                    // A var set in the environment overrides the bundled value, so constructor is the environment's.
                    await expect(response.json()).resolves.toStrictEqual({ constructor: "from-the-environment", prototype: "p" });
                } finally {
                    run.child.kill("SIGTERM");
                    await run.exited;
                }
            },
            SERVER_TEST_TIMEOUT,
        );

        it("turns a docker build that cannot start into a failed deploy result", async () => {
            expect.assertions(1);

            writeFixture(workdir);

            const npm = fakeNpm();
            const spawner: Spawner = async (descriptor) =>
                descriptor.command === "docker" ? Promise.reject(new Error("spawn docker ENOENT")) : npm(descriptor);

            await expect(deploy(workdir, { dockerAvailable: () => true, image: "my-app", spawner })).resolves.toMatchObject({
                code: 1,
                error: "docker build could not start: spawn docker ENOENT",
            });
        });

        it("bundles a CommonJS helper's package require while a define is set", async () => {
            expect.assertions(2);

            writeFixture(workdir, { wrangler: { define: { __BUILD_ID__: '"build-7"' } } });
            writeFileSync(join(workdir, "src", "helper.cjs"), `module.exports = { valid: (version) => require("semver").valid(version) };\n`, "utf8");

            const worker = join(workdir, "src", "worker.ts");

            writeFileSync(
                worker,
                `import helper from "./helper.cjs";\n\n${readFileSync(worker, "utf8").replace(
                    'case "/__fixture/env":',
                    'case "/__fixture/helper":\n                return Response.json({ version: helper.valid("1.2.3") });\n            case "/__fixture/env":',
                )}`,
                "utf8",
            );

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });

            const artifact = join(workdir, NODE_DEPLOY_DIRECTORY);

            mkdirSync(join(artifact, "node_modules"));
            symlinkSync(BETTER_SQLITE3, join(artifact, "node_modules", "better-sqlite3"), "dir");

            // Only better-sqlite3 is installed beside the server: semver must be inside server.mjs to load.
            const run = startServer(artifact, join(workdir, "data"));

            try {
                const origin = await run.listening;

                await expect(fetch(`${origin}/__fixture/helper`).then(async (response) => response.json())).resolves.toStrictEqual({ version: "1.2.3" });
            } finally {
                run.child.kill("SIGTERM");
                await run.exited;
            }
        });

        it("refuses a secrets_store binding with the reserved LUNORA_ prefix, which could never start", async () => {
            expect.assertions(1);

            writeFixture(workdir, { wrangler: { secrets_store_secrets: [{ binding: "LUNORA_SIGNING_KEY", secret_name: "s", store_id: "x" }] } });

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 2, error: expect.stringContaining("LUNORA_SIGNING_KEY") });
        });

        it("names a typed exports entry as unbound, and leaves an entrypoint's cache settings alone", async () => {
            expect.assertions(3);

            writeFixture(workdir, {
                wrangler: { exports: { default: { type: "worker" }, Nightly: { name: "nightly", type: "workflow" }, Reports: { cache: { enabled: true } } } },
            });

            const { logger, warnings } = recordingLogger();
            const deployed = await deploy(workdir, { logger });

            expect(deployed.code).toBe(0);
            // The container composes no workflow, so the declared one is named rather than silently missing.
            expect(warnings.join("\n")).toMatch(/not bound.*exports\.Nightly \(workflow\)/u);
            // The served worker (`default`, type worker) is what runs, not something missing.
            expect(warnings.join("\n")).not.toMatch(/exports\.(?:Reports|default)/u);
        });

        it("names every declared binding the server leaves unbound, including an external Durable Object", async () => {
            expect.assertions(2);

            writeFixture(workdir, {
                wrangler: {
                    durable_objects: {
                        bindings: [
                            { class_name: "ShardDO", name: "SHARD" },
                            { class_name: "Billing", name: "BILLING", script_name: "billing-worker" },
                        ],
                    },
                    flagship: [{ app_id: "app", binding: "FLAGS_SERVICE" }],
                    version_metadata: { binding: "CF_VERSION_METADATA" },
                },
            });

            const { logger, warnings } = recordingLogger();
            const deployed = await deploy(workdir, { logger });

            expect(deployed.code).toBe(0);
            expect(warnings.join("\n")).toMatch(/not bound.*flagship.*version_metadata.*durable_objects\.BILLING/u);
        });

        it("generates into the configured schemaDir, where the bundle reads it", async () => {
            expect.assertions(2);

            writeFixture(workdir, { schemaDir: "backend" });

            await expect(deploy(workdir)).resolves.toMatchObject({ code: 0 });
            expect(existsSync(join(workdir, "backend", "_generated", "crons.ts"))).toBe(true);
        });

        // A real image build pulls the base image and compiles better-sqlite3: only where an engine runs, never in CI.
        it.runIf(process.env.CI === undefined && dockerAvailable())(
            "builds the image with --image when Docker answers",
            async () => {
                expect.assertions(1);

                writeFixture(workdir);

                const image = `lunora-node-container-test:${String(process.pid)}`;

                try {
                    // The real npm and the real Docker, so the lockfile the image is built from is one npm resolved.
                    await expect(deploy(workdir, { image, spawner: defaultSpawner })).resolves.toMatchObject({ code: 0, container: { image } });
                } finally {
                    // eslint-disable-next-line sonarjs/no-os-command-from-path -- the engine resolves from PATH; fixed args, no shell
                    spawnSync("docker", ["image", "rm", "-f", image], { stdio: "ignore" });
                }
            },
            600_000,
        );
    });
});
