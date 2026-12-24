import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { REMOTE_DATA_SESSION_ENV, writeDevServerState } from "@lunora/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { REMOTE_DATA_ENVIRONMENT_VAR, REMOTE_DATA_KEY_VAR, REMOTE_DATA_PROXY_VAR, REMOTE_DATA_WRITES_VAR } from "../../../../shared/remote-data-env";
import daemonArguments from "../../src/commands/dev/daemon-arguments";
import { devFlagConflict, execute, runDevCommand } from "../../src/commands/dev/handler";
import type { DevOptions } from "../../src/commands/dev/index";
import { runDevBackground, startBackground } from "../../src/commands/dev/lifecycle";
import { planDevCommand, remoteDataRefusal } from "../../src/commands/dev/plan";
import type { RemoteDataSession } from "../../src/commands/dev/remote-data";
import { confirmRemoteWrites, remoteDataPersistDirectory, startRemoteDataSession } from "../../src/commands/dev/remote-data";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import { runExecute } from "../helpers/execute";
import type { OtherProcess } from "../helpers/live-process";
import { startOtherProcess } from "../helpers/live-process";
import { HOSTILE_BODY, HOSTILE_BODY_INERT, TERMINAL_CONTROL } from "../helpers/terminal-control";

/**
 * `lunora dev --remote-data <env>` (plan 798), the CLI half: where the deployed worker is read from, the loopback
 * proxy the local shards follow it through, and how the wrangler session is planned around it.
 */

const DEPLOYED = "https://app-staging.example.workers.dev";
const PRODUCTION = "https://app.example.workers.dev";

const capture = (): { lines: string[]; logger: Logger } => {
    const lines: string[] = [];
    const push = (message: string): void => {
        lines.push(message);
    };

    return { lines, logger: { error: push, info: push, success: push, warn: push } };
};

const link = (cwd: string, record: { env?: string; workerUrl: string }): void => {
    mkdirSync(join(cwd, ".lunora"), { recursive: true });
    writeFileSync(join(cwd, ".lunora", "project.json"), JSON.stringify(record), "utf8");
};

/** A deployed worker double: records what reached it and answers the replicaFrame admin op. */
const deployedWorker = (
    answer: (body: { args: { frame: { type: string } }; functionPath: string; shardKey: string }) => Response,
): { fetchImpl: typeof fetch; seen: { authorization: string | null; body: unknown; url: string }[] } => {
    const seen: { authorization: string | null; body: unknown; url: string }[] = [];
    const fetchImpl = (async (url: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {
            args: { frame: { type: string } };
            functionPath: string;
            shardKey: string;
        };

        seen.push({ authorization: new Headers(init?.headers).get("authorization"), body, url: url instanceof Request ? url.url : url.toString() });

        return answer(body);
    }) as typeof fetch;

    return { fetchImpl, seen };
};

const post = async (session: RemoteDataSession, body: unknown, key = session.vars[REMOTE_DATA_KEY_VAR]): Promise<Response> =>
    fetch(session.vars[REMOTE_DATA_PROXY_VAR] as string, {
        body: JSON.stringify(body),
        headers: { authorization: `Bearer ${String(key)}`, "content-type": "application/json" },
        method: "POST",
    });

let cwd: string;

describe("lunora dev --remote-data", () => {
    /** Stands in for another dev server already holding the project. */
    let other: OtherProcess;

    beforeAll(async () => {
        other = await startOtherProcess();
    });

    beforeEach(() => {
        cwd = mkdtempSync(join(tmpdir(), "lunora-remote-data-"));
        // eslint-disable-next-line no-secrets/no-secrets -- a placeholder local token, the one the deployed worker must never receive
        writeFileSync(join(cwd, ".dev.vars"), "LUNORA_ADMIN_TOKEN=local-token\n", "utf8");
        vi.stubEnv("LUNORA_ADMIN_TOKEN", "deployed-token");
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        rmSync(cwd, { force: true, recursive: true });
    });

    afterAll(() => {
        other.stop();
    });

    describe("the deployed source", () => {
        it("refuses an environment with no link", async () => {
            expect.assertions(1);

            const { logger } = capture();

            await expect(startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", logger })).rejects.toThrow(
                /no worker is linked for "staging"/u,
            );
        });

        it("refuses the production worker under another name", async () => {
            expect.assertions(1);

            link(cwd, { workerUrl: PRODUCTION });

            const { logger } = capture();

            // A link with no env is the production link, so naming it "staging" must not reach it.
            await expect(startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", logger })).rejects.toThrow(
                /no worker is linked|--remote-data production/u,
            );
        });

        it("refuses a deployed worker over plain http", async () => {
            expect.assertions(1);

            // eslint-disable-next-line sonarjs/no-clear-text-protocols -- the insecure link under test, which must be refused
            link(cwd, { env: "staging", workerUrl: "http://app-staging.example.workers.dev" });

            const { logger } = capture();

            await expect(startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", logger })).rejects.toThrow(/unusable/u);
        });

        it("refuses to start against a linked worker nobody accepted", async () => {
            expect.assertions(1);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const { logger } = capture();

            await expect(startRemoteDataSession({ cwd, environment: "staging", logger })).rejects.toThrow(
                /app-staging\.example\.workers\.dev is the worker \.lunora\/project\.json links for "staging" and was not accepted/u,
            );
        });

        it("never sends the .dev.vars token to a deployed worker", async () => {
            expect.assertions(1);

            vi.stubEnv("LUNORA_ADMIN_TOKEN", "");
            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const { logger } = capture();

            await expect(startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", logger })).rejects.toThrow(/needs its admin token/u);
        });
    });

    describe("the proxy", () => {
        let session: RemoteDataSession | undefined;

        afterEach(async () => {
            await session?.close();
            session = undefined;
        });

        it("hands the worker a loopback URL and a session key, never the admin token", async () => {
            expect.assertions(3);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });
            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", logger: capture().logger });

            expect(session.vars[REMOTE_DATA_PROXY_VAR]).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/frame$/u);
            expect(session.vars[REMOTE_DATA_ENVIRONMENT_VAR]).toBe("staging");
            expect(Object.values(session.vars)).not.toContain("deployed-token");
        });

        it("forwards a follow frame as the replicaFrame admin op, with the deployed bearer", async () => {
            expect.assertions(4);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const worker = deployedWorker(() => Response.json({ result: { cursor: 4, epoch: "e", rows: [{ doc: { _id: "a" }, table: "posts" }] } }));
            const { lines, logger } = capture();

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: worker.fetchImpl, logger });

            const response = await post(session, { frame: { type: "replica_bootstrap" }, shardKey: "tenant-7" });

            await expect(response.json()).resolves.toStrictEqual({ cursor: 4, epoch: "e", rows: [{ doc: { _id: "a" }, table: "posts" }] });
            expect(worker.seen).toStrictEqual([
                {
                    authorization: "Bearer deployed-token", // secret-scanner:allow -- placeholder token, not a credential
                    body: { args: { frame: { type: "replica_bootstrap" } }, functionPath: "__lunora_admin__:replicaFrame", shardKey: "tenant-7" },
                    url: `${DEPLOYED}/_lunora/rpc`,
                },
            ]);
            expect(lines.join("\n")).toMatch(/remote-data\[staging\] shard tenant-7: copied 1 rows/u);
            expect(lines.join("\n")).not.toContain("deployed-token");
        });

        it("refuses a caller without the session key", async () => {
            expect.assertions(2);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const worker = deployedWorker(() => Response.json({ result: {} }));

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: worker.fetchImpl, logger: capture().logger });

            const response = await post(session, { frame: { type: "replica_bootstrap" }, shardKey: "tenant-7" }, "guess");

            expect(response.status).toBe(403);
            expect(worker.seen).toHaveLength(0);
        });

        it("forwards nothing but the two follow frames", async () => {
            expect.assertions(4);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const worker = deployedWorker(() => Response.json({ result: {} }));

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: worker.fetchImpl, logger: capture().logger });

            await expect(post(session, { frame: { changes: [], type: "applyCdc" }, shardKey: "tenant-7" }).then((response) => response.status)).resolves.toBe(
                400,
            );
            await expect(
                post(session, { frame: { sinceSeq: -1, type: "replica_pull" }, shardKey: "tenant-7" }).then((response) => response.status),
            ).resolves.toBe(400);
            await expect(post(session, { frame: { type: "replica_bootstrap" } }).then((response) => response.status)).resolves.toBe(400);
            expect(worker.seen).toHaveLength(0);
        });

        it("passes a deployed refusal through, and says it in the terminal", async () => {
            expect.assertions(3);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const worker = deployedWorker(() =>
                Response.json({ error: { code: "ADMIN_FORBIDDEN", message: "admin endpoint requires a valid admin bearer" } }, { status: 403 }),
            );
            const { lines, logger } = capture();

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: worker.fetchImpl, logger });

            const response = await post(session, { frame: { sinceSeq: 3, type: "replica_pull" }, shardKey: "tenant-7" });

            expect(response.status).toBe(403);
            await expect(response.json()).resolves.toStrictEqual({
                error: { code: "ADMIN_FORBIDDEN", message: "admin endpoint requires a valid admin bearer" },
            });
            expect(lines.join("\n")).toMatch(/remote-data\[staging\] shard tenant-7: ADMIN_FORBIDDEN/u);
        });

        it("strips terminal control sequences from the error code and message of a deployed refusal in the terminal, and passes the answer on whole", async () => {
            expect.assertions(3);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const worker = deployedWorker(() => Response.json({ error: { code: HOSTILE_BODY, message: HOSTILE_BODY } }, { status: 403 }));
            const { lines, logger } = capture();

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: worker.fetchImpl, logger });

            const response = await post(session, { frame: { sinceSeq: 3, type: "replica_pull" }, shardKey: "tenant-7" });

            expect(lines.join(" ")).not.toMatch(TERMINAL_CONTROL);
            expect(lines).toContain(`remote-data[staging] shard tenant-7: ${HOSTILE_BODY_INERT}: ${HOSTILE_BODY_INERT}`);
            // The shard still gets the real values: only what the terminal prints is cleaned.
            await expect(response.json()).resolves.toStrictEqual({ error: { code: HOSTILE_BODY, message: HOSTILE_BODY } });
        });

        it("strips terminal control sequences from the reason a deployed worker could not be reached", async () => {
            expect.assertions(2);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const unreachable = (async () => {
                throw new Error(HOSTILE_BODY);
            }) as typeof fetch;
            const { lines, logger } = capture();

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: unreachable, logger });

            await post(session, { frame: { sinceSeq: 3, type: "replica_pull" }, shardKey: "tenant-7" });

            expect(lines.join(" ")).not.toMatch(TERMINAL_CONTROL);
            expect(lines).toContain(`remote-data[staging] shard tenant-7: could not reach ${DEPLOYED}: ${HOSTILE_BODY_INERT}`);
        });

        it("strips terminal control sequences from the changelog cursor a deployed commit answers with", async () => {
            expect.assertions(3);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const answers = [{ cursor: HOSTILE_BODY }, { cursor: HOSTILE_BODY, replayed: true, result: "n1" }];
            const worker = deployedWorker(() => Response.json({ result: answers.shift() }));
            const { lines, logger } = capture();

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: worker.fetchImpl, logger, writes: true });

            const set = { baseSeq: 4, epoch: "e", tables: ["posts"], writes: [{ doc: { title: "hi" }, id: "p1", op: "insert", table: "posts" }] };

            await post(session, { frame: { set, type: "remote_write" }, shardKey: "tenant-7" });
            await post(session, { frame: { set, type: "remote_write" }, shardKey: "tenant-7" });

            expect(lines.join(" ")).not.toMatch(TERMINAL_CONTROL);
            expect(lines).toContain(`remote-data[staging] shard tenant-7: committed 1 write(s) (changelog seq ${HOSTILE_BODY_INERT})`);
            expect(lines).toContain(
                `remote-data[staging] shard tenant-7: answered a retried mutation from its earlier commit (changelog seq ${HOSTILE_BODY_INERT})`,
            );
        });

        it("takes the dev server's confirmation of the wiring only with the session key", async () => {
            expect.assertions(4);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });
            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", logger: capture().logger });

            const confirm = async (key: string): Promise<number> => {
                const response = await fetch(session?.ackUrl ?? "", { headers: { authorization: `Bearer ${key}` }, method: "POST" });

                return response.status;
            };

            await expect(confirm("guess")).resolves.toBe(403);
            await expect(session.waitForAck(0)).resolves.toBe(false);
            await expect(confirm(String(session.vars[REMOTE_DATA_KEY_VAR]))).resolves.toBe(204);
            await expect(session.waitForAck(60_000)).resolves.toBe(true);
        });

        it("refuses a write set in a read-only session, and gives the worker no writes var", async () => {
            expect.assertions(3);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const worker = deployedWorker(() => Response.json({ result: { cursor: 9 } }));

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: worker.fetchImpl, logger: capture().logger });

            const response = await post(session, { frame: { set: { writes: [] }, type: "remote_write" }, shardKey: "tenant-7" });

            expect(response.status).toBe(400);
            expect(worker.seen).toHaveLength(0);
            expect(session.vars[REMOTE_DATA_WRITES_VAR]).toBeUndefined();
        });

        it("forwards a write set as commitRemoteWrites in a writes session, and logs the commit", async () => {
            expect.assertions(4);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const worker = deployedWorker(() => Response.json({ result: { cursor: 9 } }));
            const { lines, logger } = capture();

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: worker.fetchImpl, logger, writes: true });

            const set = { baseSeq: 4, epoch: "e", tables: ["posts"], writes: [{ doc: { title: "hi" }, id: "p1", op: "insert", table: "posts" }] };
            const response = await post(session, { frame: { set, type: "remote_write" }, shardKey: "tenant-7" });

            await expect(response.json()).resolves.toStrictEqual({ cursor: 9 });
            expect(worker.seen.map((seen) => seen.body)).toStrictEqual([
                { args: set, functionPath: "__lunora_admin__:commitRemoteWrites", shardKey: "tenant-7" },
            ]);
            expect(session.vars[REMOTE_DATA_WRITES_VAR]).toBe("1");
            expect(lines.join("\n")).toMatch(/remote-data\[staging\] shard tenant-7: committed 1 write\(s\) \(changelog seq 9\)/u);
        });

        it("logs a retried mutation's probe only when it found an earlier commit", async () => {
            expect.assertions(2);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const answers = [{ cursor: 9 }, { cursor: 9, replayed: true, result: "n1" }];
            const worker = deployedWorker(() => Response.json({ result: answers.shift() }));
            const { lines, logger } = capture();

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: worker.fetchImpl, logger, writes: true });

            const probe = { baseSeq: 4, epoch: "e", replay: { mutationId: "m-1", namespace: "u" }, tables: [], writes: [] };

            await post(session, { frame: { set: probe, type: "remote_write" }, shardKey: "tenant-7" });

            expect(lines.join("\n")).not.toMatch(/committed 0 write/u);

            await post(session, { frame: { set: probe, type: "remote_write" }, shardKey: "tenant-7" });

            expect(lines.join("\n")).toMatch(/answered a retried mutation from its earlier commit \(changelog seq 9\)/u);
        });

        it("passes a write conflict's data through, so the shard knows where to pull to", async () => {
            expect.assertions(2);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const conflict = { code: "REMOTE_WRITE_CONFLICT", data: { conflict: "changed", cursor: 12 }, message: "changed since" };
            const worker = deployedWorker(() => Response.json({ error: conflict }, { status: 409 }));

            session = await startRemoteDataSession({
                acceptLinked: true,
                cwd,
                environment: "staging",
                fetchImpl: worker.fetchImpl,
                logger: capture().logger,
                writes: true,
            });

            const response = await post(session, { frame: { set: { writes: [] }, type: "remote_write" }, shardKey: "tenant-7" });

            expect(response.status).toBe(409);
            await expect(response.json()).resolves.toStrictEqual({ error: conflict });
        });

        it("starts from an empty mirror and deletes it when the session ends", async () => {
            expect.assertions(3);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const directory = remoteDataPersistDirectory(cwd, "staging");

            mkdirSync(directory, { recursive: true });
            writeFileSync(join(directory, "stale.sqlite"), "old follow position", "utf8");
            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", logger: capture().logger });

            expect(session.persistDirectory).toBe(directory);
            expect(existsSync(join(directory, "stale.sqlite"))).toBe(false);

            mkdirSync(directory, { recursive: true });
            await session.close();

            expect(existsSync(directory)).toBe(false);
        });

        it("leaves a live sibling session's mirror alone and clears a dead one's", async () => {
            expect.assertions(3);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            // The parent of this test process is alive; a PID above any kernel's pid_max is not.
            const live = remoteDataPersistDirectory(cwd, "staging", process.ppid);
            const dead = remoteDataPersistDirectory(cwd, "staging", 999_999_999);

            mkdirSync(live, { recursive: true });
            mkdirSync(dead, { recursive: true });
            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", logger: capture().logger });

            expect(existsSync(dead)).toBe(false);
            expect(existsSync(live)).toBe(true);

            await session.close();

            expect(existsSync(live)).toBe(true);
        });

        it("keeps an environment linked as .. inside remote-data/, so starting it cannot delete .lunora", async () => {
            expect.assertions(3);

            link(cwd, { env: "..", workerUrl: DEPLOYED });
            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "..", logger: capture().logger });

            expect(session.persistDirectory).toBe(join(cwd, ".lunora", "remote-data", "_.", String(process.pid)));
            expect(existsSync(join(cwd, ".lunora", "project.json"))).toBe(true);

            await session.close();

            expect(existsSync(join(cwd, ".lunora", "project.json"))).toBe(true);
        });

        it("answers 504 when the deployed worker never does, so a hung request cannot hold the shard's reads", async () => {
            expect.assertions(2);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            let reached: () => void = () => {};
            const arrived = new Promise<void>((resolve) => {
                reached = resolve;
            });
            const hanging = (async (_url: RequestInfo | URL, init?: RequestInit) => {
                reached();

                return new Promise<Response>((_resolve, reject) => {
                    init?.signal?.addEventListener("abort", () => {
                        reject(new Error("aborted"));
                    });
                });
            }) as typeof fetch;

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: hanging, logger: capture().logger });
            vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

            try {
                const answer = post(session, { frame: { sinceSeq: 0, type: "replica_pull" }, shardKey: "tenant-7" });

                await arrived;
                await vi.advanceTimersByTimeAsync(25_000);

                const response = await answer;

                expect(response.status).toBe(504);
                await expect(response.json()).resolves.toStrictEqual({
                    error: { code: "REMOTE_DATA_UNAVAILABLE", message: `${DEPLOYED} did not answer within 25s` },
                });
            } finally {
                vi.useRealTimers();
            }
        });

        it("answers 504 when the deployed worker sends its headers and then stalls the body", async () => {
            expect.assertions(1);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            let reached: () => void = () => {};
            const arrived = new Promise<void>((resolve) => {
                reached = resolve;
            });
            const stalling = (async (_url: RequestInfo | URL, init?: RequestInit) => {
                const body = new ReadableStream<Uint8Array>({
                    start: (controller) => {
                        init?.signal?.addEventListener("abort", () => {
                            controller.error(new Error("aborted"));
                        });
                        reached();
                    },
                });

                return new Response(body, { headers: { "content-type": "application/json" }, status: 200 });
            }) as typeof fetch;

            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", fetchImpl: stalling, logger: capture().logger });
            vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

            try {
                const answer = post(session, { frame: { sinceSeq: 0, type: "replica_pull" }, shardKey: "tenant-7" });

                await arrived;
                await vi.advanceTimersByTimeAsync(25_000);

                const response = await answer;

                expect(response.status).toBe(504);
            } finally {
                vi.useRealTimers();
            }
        });

        it("removes the mirror before close() settles, since the dev teardown exits without awaiting it", async () => {
            expect.assertions(1);

            link(cwd, { env: "staging", workerUrl: DEPLOYED });
            session = await startRemoteDataSession({ acceptLinked: true, cwd, environment: "staging", logger: capture().logger });
            mkdirSync(session.persistDirectory, { recursive: true });

            const closing = session.close();

            expect(existsSync(session.persistDirectory)).toBe(false);

            await closing;
        });
    });

    describe("the plan", () => {
        const fakeSession = (close: RemoteDataSession["close"] = async () => {}, acknowledged = true, writes = false): RemoteDataSession => {
            return {
                ackUrl: "http://127.0.0.1:1/ack",
                close,
                environment: "staging",
                origin: DEPLOYED,
                persistDirectory: join(cwd, ".lunora", "remote-data", "staging"),
                vars: { [REMOTE_DATA_ENVIRONMENT_VAR]: "staging", [REMOTE_DATA_KEY_VAR]: "k", [REMOTE_DATA_PROXY_VAR]: "http://127.0.0.1:1/frame" },
                waitForAck: async () => acknowledged,
                writes,
            };
        };

        it("runs wrangler on a temp config carrying the vars, remote bindings on, the mirror persisted apart", () => {
            expect.assertions(5);

            const close = vi.fn<RemoteDataSession["close"]>(async () => {});
            let materialized: { environment?: string; remote: boolean; vars?: Readonly<Record<string, string>> } | undefined;
            const plan = planDevCommand({
                cwd,
                flavor: "wrangler",
                logger: capture().logger,
                materializeDev: (options) => {
                    materialized = options;

                    return { cleanup: () => {}, configPath: join(cwd, "wrangler.dev-tmp.jsonc"), remoteBindings: [], withheld: [] };
                },
                remoteDataSession: fakeSession(close),
            });
            const { args } = plan.wrangler;

            expect(materialized).toMatchObject({ environment: "staging", remote: true, vars: { [REMOTE_DATA_ENVIRONMENT_VAR]: "staging" } });
            expect(args.slice(args.indexOf("--persist-to"), args.indexOf("--persist-to") + 2)).toStrictEqual([
                "--persist-to",
                join(cwd, ".lunora", "remote-data", "staging"),
            ]);
            expect(args).toContain("--config");
            expect(plan.remoteData).toStrictEqual({ environment: "staging", origin: DEPLOYED, writable: false });

            plan.remote.cleanup();

            expect(close).toHaveBeenCalledTimes(1);
        });

        it("refuses to plan when no wrangler config exists yet to carry the proxy vars", () => {
            expect.assertions(1);

            expect(() =>
                planDevCommand({
                    cwd,
                    flavor: "wrangler",
                    logger: capture().logger,
                    materializeDev: () => {
                        return { cleanup: () => {}, reason: "wrangler.jsonc not found", remoteBindings: [], withheld: [] };
                    },
                    remoteDataSession: fakeSession(),
                }),
            ).toThrow(/--remote-data staging needs a wrangler config before `lunora dev` starts \(wrangler\.jsonc not found\)/u);
        });

        it("refuses an undeclared environment while CLOUDFLARE_ENV would make wrangler run another one", () => {
            expect.assertions(2);

            vi.stubEnv("CLOUDFLARE_ENV", "production");

            const cleanup = vi.fn<() => void>();

            expect(() =>
                planDevCommand({
                    cwd,
                    flavor: "wrangler",
                    logger: capture().logger,
                    materializeDev: () => {
                        return { cleanup, configPath: join(cwd, "wrangler.dev-tmp.jsonc"), remoteBindings: [], withheld: [] };
                    },
                    remoteDataSession: fakeSession(),
                }),
            ).toThrow(/CLOUDFLARE_ENV=production/u);
            expect(cleanup).toHaveBeenCalledTimes(1);
        });

        it("runs wrangler in the environment whose bindings the temp config edited", () => {
            expect.assertions(1);

            const plan = planDevCommand({
                cwd,
                flavor: "wrangler",
                logger: capture().logger,
                materializeDev: () => {
                    return { cleanup: () => {}, configPath: join(cwd, "wrangler.dev-tmp.jsonc"), environment: "staging", remoteBindings: [], withheld: [] };
                },
                remoteDataSession: fakeSession(),
            });
            const { args } = plan.wrangler;

            expect(args.slice(args.indexOf("--env"), args.indexOf("--env") + 2)).toStrictEqual(["--env", "staging"]);
        });

        it.each([
            [{ flavor: "vite" as const }, /@lunora\/rspack/u],
            [{ flavor: "wrangler" as const, target: "node" }, /--target node/u],
            [{ flavor: "wrangler" as const, worker: false }, /--no-worker/u],
            [{ flavor: "framework-worker" as const, tunnel: { allowMail: [] } }, /--tunnel/u],
            [{ flavor: "wrangler" as const, tunnel: { allowMail: [] } }, /--tunnel/u],
        ])("refuses what it cannot run: %o", ({ flavor, ...options }, message) => {
            expect.assertions(1);

            writeFileSync(join(cwd, "package.json"), JSON.stringify({ devDependencies: { "@lunora/rspack": "1.0.0" } }), "utf8");

            expect(remoteDataRefusal(options, flavor, cwd)).toMatch(message);
        });

        it("runs where @lunora/vite or the framework-worker sidecar owns the shard worker", () => {
            expect.assertions(3);

            writeFileSync(join(cwd, "package.json"), JSON.stringify({ devDependencies: { "@lunora/vite": "1.0.0" } }), "utf8");

            expect(remoteDataRefusal({}, "vite", cwd)).toBeUndefined();
            // `--no-worker` names nothing to drop where the framework dev server owns the worker.
            expect(remoteDataRefusal({ worker: false }, "vite", cwd)).toBeUndefined();
            expect(remoteDataRefusal({}, "framework-worker", cwd)).toBeUndefined();
        });

        it("hands the Vite dev server the session: worker vars and the mirror directory, remote on, closed with dev", () => {
            expect.assertions(4);

            const close = vi.fn<RemoteDataSession["close"]>(async () => {});
            const plan = planDevCommand({ cwd, flavor: "vite", logger: capture().logger, remoteDataSession: fakeSession(close) });
            const handed = JSON.parse(plan.wrangler.env?.[REMOTE_DATA_SESSION_ENV] ?? "{}") as unknown;

            expect(handed).toStrictEqual({
                environment: "staging",
                origin: DEPLOYED,
                worker: { ackUrl: "http://127.0.0.1:1/ack", persistDirectory: join(cwd, ".lunora", "remote-data", "staging"), vars: fakeSession().vars },
                writable: false,
            });
            expect(plan.remote.enabled).toBe(true);
            expect(plan.remoteData).toStrictEqual({ environment: "staging", origin: DEPLOYED, writable: false });

            plan.remote.cleanup();

            expect(close).toHaveBeenCalledTimes(1);
        });

        it("waits for the confirmation only where the dev server wires the shard worker", () => {
            expect.assertions(3);

            const materializeDev = (): ReturnType<NonNullable<Parameters<typeof planDevCommand>[0]["materializeDev"]>> => {
                return { cleanup: () => {}, configPath: join(cwd, "wrangler.tmp.jsonc"), remoteBindings: [], withheld: [] };
            };
            const planned = (flavor: "framework-worker" | "vite" | "wrangler") =>
                planDevCommand({ cwd, flavor, logger: capture().logger, materializeDev, remoteDataSession: fakeSession() });

            expect(planned("vite").awaitRemoteDataAck).toBeTypeOf("function");
            expect(planned("wrangler").awaitRemoteDataAck).toBeUndefined();
            expect(planned("framework-worker").awaitRemoteDataAck).toBeUndefined();
        });

        it.each(["framework-worker", "vite", "wrangler"] as const)(
            "marks a %s session started with --allow-remote-writes writable for the banners",
            (flavor) => {
                expect.assertions(2);

                const plan = planDevCommand({
                    cwd,
                    flavor,
                    logger: capture().logger,
                    materializeDev: () => {
                        return { cleanup: () => {}, configPath: join(cwd, "wrangler.tmp.jsonc"), remoteBindings: [], withheld: [] };
                    },
                    remoteDataSession: fakeSession(undefined, true, true),
                });
                // The wrangler flavor's studio is the CLI's own server, which reads `plan.remoteData`; the Vite
                // flavors' studio runs in the dev server and reads the session facts from its env.
                const handed = plan.wrangler.env?.[REMOTE_DATA_SESSION_ENV];

                expect(plan.remoteData?.writable).toBe(true);
                expect(handed === undefined ? undefined : (JSON.parse(handed) as { writable: boolean }).writable).toBe(
                    flavor === "wrangler" ? undefined : true,
                );
            },
        );

        it("stops a Vite session whose dev server never confirms it wired the worker", async () => {
            expect.assertions(3);

            writeFileSync(join(cwd, "package.json"), JSON.stringify({ devDependencies: { "@lunora/vite": "1.0.0" } }), "utf8");

            const { lines, logger } = capture();
            const kill = vi.fn<(signal: NodeJS.Signals) => void>();
            const result = await runDevCommand({
                codegen: false,
                cwd,
                flavor: "vite",
                logger,
                remoteData: "staging",
                startRemoteData: async () => fakeSession(undefined, false),
                // Exits only once killed: a dev server that would have kept serving local rows.
                startWorker: () => {
                    let exit: (code: number) => void = () => {};

                    return {
                        exited: new Promise<number>((resolve) => {
                            exit = resolve;
                        }),
                        kill: (signal) => {
                            kill(signal);
                            exit(0);
                        },
                    };
                },
            });

            expect(result.code).toBe(EXIT_CODE.FAILURE);
            expect(kill).toHaveBeenCalledWith("SIGTERM");
            expect(lines.join("\n")).toMatch(/--remote-data staging: the dev server did not confirm .*lunora\(\)/u);
        });

        it("force-kills a dev server that ignores the SIGTERM sent when the confirmation never comes", async () => {
            expect.assertions(2);

            writeFileSync(join(cwd, "package.json"), JSON.stringify({ devDependencies: { "@lunora/vite": "1.0.0" } }), "utf8");
            vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

            const kill = vi.fn<(signal: NodeJS.Signals) => void>();
            let terminated: () => void = () => {};
            const termed = new Promise<void>((resolve) => {
                terminated = resolve;
            });

            try {
                const run = runDevCommand({
                    codegen: false,
                    cwd,
                    flavor: "vite",
                    logger: capture().logger,
                    remoteData: "staging",
                    startRemoteData: async () => fakeSession(undefined, false),
                    // Exits only on SIGKILL: a dev server stuck in its shutdown.
                    startWorker: () => {
                        let exit: (code: number) => void = () => {};

                        return {
                            exited: new Promise<number>((resolve) => {
                                exit = resolve;
                            }),
                            kill: (signal) => {
                                kill(signal);

                                if (signal === "SIGTERM") {
                                    terminated();
                                } else {
                                    exit(1);
                                }
                            },
                        };
                    },
                });

                await termed;
                await vi.runOnlyPendingTimersAsync();

                const result = await run;

                expect(result.code).toBe(EXIT_CODE.FAILURE);
                expect(kill.mock.calls.map(([signal]) => signal)).toStrictEqual(["SIGTERM", "SIGKILL"]);
            } finally {
                vi.useRealTimers();
            }
        });

        it("stops the dev server on a SIGTERM that arrives while it waits for the confirmation", async () => {
            expect.assertions(3);

            writeFileSync(join(cwd, "package.json"), JSON.stringify({ devDependencies: { "@lunora/vite": "1.0.0" } }), "utf8");

            const close = vi.fn<RemoteDataSession["close"]>(async () => {});
            const kill = vi.fn<(signal: NodeJS.Signals) => void>();
            let waiting: () => void = () => {};
            const inWait = new Promise<void>((resolve) => {
                waiting = resolve;
            });
            let answer: (wired: boolean) => void = () => {};
            const run = runDevCommand({
                codegen: false,
                cwd,
                flavor: "vite",
                logger: capture().logger,
                remoteData: "staging",
                startRemoteData: async () => {
                    return {
                        ...fakeSession(close),
                        waitForAck: async () => {
                            waiting();

                            return await new Promise<boolean>((resolve) => {
                                answer = resolve;
                            });
                        },
                    };
                },
                startWorker: () => {
                    let exit: (code: number) => void = () => {};

                    return {
                        exited: new Promise<number>((resolve) => {
                            exit = resolve;
                        }),
                        kill: (signal) => {
                            kill(signal);
                            exit(0);
                        },
                    };
                },
            });

            await inWait;
            process.emit("SIGTERM");

            const killedBySignal = kill.mock.calls.length;

            // Ends a run the signal did not reach, so a regression fails the assertions rather than hanging.
            answer(false);

            const result = await run;

            expect(killedBySignal).toBe(1);
            expect(result.code).toBe(0);
            expect(close).toHaveBeenCalledTimes(1);
        });

        it("runs a Vite session once its dev server confirms the wiring", async () => {
            expect.assertions(1);

            writeFileSync(join(cwd, "package.json"), JSON.stringify({ devDependencies: { "@lunora/vite": "1.0.0" } }), "utf8");

            const result = await runDevCommand({
                codegen: false,
                cwd,
                flavor: "vite",
                logger: capture().logger,
                remoteData: "staging",
                startRemoteData: async () => fakeSession(),
                startWorker: () => {
                    return { exited: Promise.resolve(0), kill: () => {} };
                },
            });

            expect(result.code).toBe(0);
        });

        it("runs the framework-worker sidecar on a temp copy of wrangler.dev.jsonc, the mirror persisted apart", () => {
            expect.assertions(4);

            let materialized: { remote: boolean; resourcesFrom?: string; vars?: Readonly<Record<string, string>>; wranglerPath?: string } | undefined;
            const plan = planDevCommand({
                cwd,
                flavor: "framework-worker",
                logger: capture().logger,
                materializeDev: (options) => {
                    materialized = options;

                    return { cleanup: () => {}, configPath: join(cwd, "wrangler.sidecar-tmp.jsonc"), remoteBindings: [], withheld: [] };
                },
                remoteDataSession: fakeSession(),
            });
            const args = plan.sidecar?.args ?? [];

            expect(materialized).toMatchObject({
                remote: true,
                resourcesFrom: join(cwd, "wrangler.jsonc"),
                vars: fakeSession().vars,
                wranglerPath: join(cwd, "wrangler.dev.jsonc"),
            });
            expect(args[args.indexOf("--config") + 1]).toBe(join(cwd, "wrangler.sidecar-tmp.jsonc"));
            expect(args[args.indexOf("--persist-to") + 1]).toBe(join(cwd, ".lunora", "remote-data", "staging"));
            // The framework dev server shows the banner; the sidecar, not it, runs the shards.
            expect(JSON.parse(plan.wrangler.env?.[REMOTE_DATA_SESSION_ENV] ?? "{}")).not.toHaveProperty("worker");
        });

        it("refuses to run the framework-worker sidecar on an undeclared environment while CLOUDFLARE_ENV names another", () => {
            expect.assertions(2);

            vi.stubEnv("CLOUDFLARE_ENV", "production");

            const cleanup = vi.fn<() => void>();

            expect(() =>
                planDevCommand({
                    cwd,
                    flavor: "framework-worker",
                    logger: capture().logger,
                    materializeDev: () => {
                        return { cleanup, configPath: join(cwd, "wrangler.sidecar-tmp.jsonc"), remoteBindings: [], withheld: [] };
                    },
                    remoteDataSession: fakeSession(),
                }),
            ).toThrow(/CLOUDFLARE_ENV=production/u);
            expect(cleanup).toHaveBeenCalledTimes(1);
        });

        it("runs the framework-worker sidecar in the environment whose bindings its config copy edited", () => {
            expect.assertions(2);

            let materialized: { environment?: string } | undefined;
            const plan = planDevCommand({
                cwd,
                flavor: "framework-worker",
                logger: capture().logger,
                materializeDev: (options) => {
                    materialized = options;

                    return { cleanup: () => {}, configPath: join(cwd, "wrangler.sidecar-tmp.jsonc"), environment: "staging", remoteBindings: [], withheld: [] };
                },
                remoteDataSession: fakeSession(),
            });
            const args = plan.sidecar?.args ?? [];

            expect(materialized?.environment).toBe("staging");
            expect(args.slice(args.indexOf("--env"), args.indexOf("--env") + 2)).toStrictEqual(["--env", "staging"]);
        });

        it("leaves no service config copy behind when the sidecar cannot be pointed at the deployed shards", () => {
            expect.assertions(2);

            const cleanup = vi.fn<() => void>();
            const materializeServiceConfigs = vi.fn<NonNullable<Parameters<typeof planDevCommand>[0]["materializeServiceConfigs"]>>(() => {
                return { cleanup, configPaths: [join(cwd, "svc", ".wrangler.lunora-service.1.1.jsonc")], withheld: [] };
            });

            expect(() =>
                planDevCommand({
                    cwd,
                    flavor: "framework-worker",
                    logger: capture().logger,
                    materializeDev: () => {
                        return { cleanup: () => {}, reason: "wrangler.dev.jsonc not found", remoteBindings: [], withheld: [] };
                    },
                    materializeServiceConfigs,
                    remoteDataSession: fakeSession(),
                }),
            ).toThrow(/wrangler\.dev\.jsonc not found/u);
            expect(cleanup).toHaveBeenCalledTimes(materializeServiceConfigs.mock.calls.length);
        });

        it("removes the sidecar's config copy when the service configs cannot be planned", () => {
            expect.assertions(2);

            const cleanup = vi.fn<() => void>();

            expect(() =>
                planDevCommand({
                    cwd,
                    flavor: "framework-worker",
                    logger: capture().logger,
                    materializeDev: () => {
                        return { cleanup, configPath: join(cwd, "wrangler.sidecar-tmp.jsonc"), remoteBindings: [], withheld: [] };
                    },
                    materializeServiceConfigs: () => {
                        throw new Error("service config unreadable");
                    },
                    remoteDataSession: fakeSession(),
                }),
            ).toThrow(/service config unreadable/u);
            expect(cleanup).toHaveBeenCalledTimes(1);
        });

        it("names the sidecar's deployed bindings, and that an action can write them, in the terminal", async () => {
            expect.assertions(3);

            const { lines, logger } = capture();
            const result = await runDevCommand({
                codegen: false,
                cwd,
                flavor: "framework-worker",
                logger,
                materializeDev: () => {
                    return {
                        cleanup: () => {},
                        configPath: join(cwd, "wrangler.sidecar-tmp.jsonc"),
                        remoteBindings: [{ binding: "DB", kind: "D1", path: [0], section: "d1_databases" }],
                        withheld: [],
                    };
                },
                remoteData: "staging",
                startRemoteData: async () => fakeSession(),
                startWorker: () => {
                    return { exited: Promise.resolve(0), kill: () => {} };
                },
            });

            expect(result.plan.remote.bindings).toStrictEqual(["DB (D1)"]);
            expect(lines).toContain("  ➜  Remote:     DB (D1) → deployed worker");
            expect(lines.join("\n")).toMatch(/an action that writes one directly is not refused/u);
        });

        it("refuses to plan a sidecar it cannot point at the deployed shards", () => {
            expect.assertions(1);

            expect(() =>
                planDevCommand({
                    cwd,
                    flavor: "framework-worker",
                    logger: capture().logger,
                    materializeDev: () => {
                        return { cleanup: () => {}, reason: "wrangler.dev.jsonc not found", remoteBindings: [], withheld: [] };
                    },
                    remoteDataSession: fakeSession(),
                }),
            ).toThrow(/wrangler\.dev\.jsonc not found/u);
        });

        it("tells the studio server about the session", async () => {
            expect.assertions(1);

            const startStudio = vi.fn<NonNullable<Parameters<typeof runDevCommand>[0]["startStudio"]>>(async () => {
                return { close: async () => {}, url: "http://127.0.0.1:5174" };
            });

            await runDevCommand({
                codegen: false,
                cwd,
                findFreePort: async () => 8787,
                flavor: "wrangler",
                logger: capture().logger,
                materializeDev: () => {
                    return { cleanup: () => {}, configPath: join(cwd, "wrangler.dev-tmp.jsonc"), remoteBindings: [], withheld: [] };
                },
                remoteData: "staging",
                startRemoteData: async () => fakeSession(),
                startStudio,
                startWorker: () => {
                    return { exited: Promise.resolve(0), kill: () => {} };
                },
            });

            expect(startStudio).toHaveBeenCalledWith(expect.objectContaining({ remoteData: { environment: "staging", writable: false } }));
        });

        it("tells the studio server a session started with --allow-remote-writes is writable", async () => {
            expect.assertions(1);

            const startStudio = vi.fn<NonNullable<Parameters<typeof runDevCommand>[0]["startStudio"]>>(async () => {
                return { close: async () => {}, url: "http://127.0.0.1:5174" };
            });

            await runDevCommand({
                codegen: false,
                cwd,
                findFreePort: async () => 8787,
                flavor: "wrangler",
                logger: capture().logger,
                materializeDev: () => {
                    return { cleanup: () => {}, configPath: join(cwd, "wrangler.dev-tmp.jsonc"), remoteBindings: [], withheld: [] };
                },
                remoteData: "staging",
                remoteDataWrites: true,
                startRemoteData: async (options) => fakeSession(undefined, true, options.writes === true),
                startStudio,
                startWorker: () => {
                    return { exited: Promise.resolve(0), kill: () => {} };
                },
            });

            expect(startStudio).toHaveBeenCalledWith(expect.objectContaining({ remoteData: { environment: "staging", writable: true } }));
        });

        it("starts a Vite project's background session through the daemon, which keeps the proxy alive", async () => {
            expect.assertions(1);

            writeFileSync(join(cwd, "package.json"), JSON.stringify({ devDependencies: { "@lunora/vite": "1.0.0" } }), "utf8");

            let command: string | undefined;

            await startBackground({
                cwd,
                jsonLogs: false,
                logger: capture().logger,
                options: { remoteData: "staging" } as DevOptions,
                remote: true,
                run: (options) => {
                    command = options.command.command;

                    return Promise.resolve({ code: 0 });
                },
            });

            expect(command).toBe(process.execPath);
        });

        it("waits on a Vite background session's daemon record, whose guessed URL answers before lunora() confirms the wiring", async () => {
            expect.assertions(2);

            writeFileSync(join(cwd, "package.json"), JSON.stringify({ devDependencies: { "@lunora/vite": "1.0.0" } }), "utf8");

            let background: Parameters<NonNullable<Parameters<typeof startBackground>[0]["run"]>>[0] | undefined;

            await startBackground({
                cwd,
                jsonLogs: false,
                logger: capture().logger,
                options: { remoteData: "staging" } as DevOptions,
                remote: true,
                run: (options) => {
                    background = options;

                    return Promise.resolve({ code: 0 });
                },
            });

            const result = await runDevBackground({
                ...(background as NonNullable<typeof background>),
                pollIntervalMs: 1,
                probe: async () => true,
                readyTimeoutMs: 2000,
                spawnDetached: () => {
                    // The daemon's placeholder, which only the dev-state plugin of a wired Vite server replaces.
                    writeDevServerState(cwd, {
                        launcherPid: process.pid,
                        mode: "cli",
                        pid: other.pid,
                        provisional: true,
                        startedAt: other.startedAt,
                        url: "http://localhost:5173",
                    });

                    // It stops the server once the confirmation deadline passes.
                    return { exited: Promise.resolve(1), pid: other.pid };
                },
            });

            expect(background?.requireServerRecord).toBe(true);
            expect(result.code).toBe(1);
        });

        it("refuses an Rsbuild project as a usage error, before anything starts", async () => {
            expect.assertions(1);

            vi.stubEnv("LUNORA_AGENT_MODE", "0");
            writeFileSync(join(cwd, "package.json"), JSON.stringify({ devDependencies: { "@lunora/rspack": "1.0.0" } }), "utf8");

            const outcome = await runExecute<DevOptions & { format: string }>(execute, {
                commandName: "dev",
                cwd,
                options: { format: "json", remoteData: "staging" },
            });

            expect(outcome.document).toStrictEqual({ code: EXIT_CODE.USAGE });
        });

        it("does not start against the linked worker until it is accepted, and names its host either way", async () => {
            expect.assertions(4);

            vi.stubEnv("LUNORA_AGENT_MODE", "0");
            link(cwd, { env: "staging", workerUrl: DEPLOYED });

            const stderr: string[] = [];

            vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => {
                stderr.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));

                return true;
            });

            const refused = await runExecute<DevOptions & { format: string }>(execute, {
                commandName: "dev",
                cwd,
                options: { format: "json", remoteData: "staging" },
            });

            expect(refused.document).toStrictEqual({ code: EXIT_CODE.USAGE });
            expect(stderr.join("")).toMatch(/app-staging\.example\.workers\.dev is the worker \.lunora\/project\.json links for "staging".*pass --yes/u);

            stderr.length = 0;

            // Past the gate, the bad --api-spec stops the start before anything is spawned.
            await runExecute<DevOptions & { format: string }>(execute, {
                commandName: "dev",
                cwd,
                options: { apiSpec: "bogus", format: "json", remoteData: "staging", yes: true },
            });

            expect(stderr.join("")).toMatch(/sending the admin token to app-staging\.example\.workers\.dev.*accepted by --yes/u);
            expect(stderr.join("")).toContain("invalid --api-spec");
        });

        it("refuses --local with it, and an empty environment", () => {
            expect.assertions(2);

            const base = { allowMail: undefined, local: undefined, remote: undefined, tunnel: undefined };

            expect(devFlagConflict({ ...base, local: true, remoteData: "staging" })).toMatch(/--remote-data/u);
            expect(devFlagConflict({ ...base, remoteData: "" })).toMatch(/names the deployed environment/u);
        });

        it("refuses --allow-remote-writes without --remote-data, and --yes without --remote-data", () => {
            expect.assertions(4);

            const base = { allowMail: undefined, local: undefined, remote: undefined, tunnel: undefined };

            expect(devFlagConflict({ ...base, allowRemoteWrites: true })).toMatch(/add `--remote-data <env>`/u);
            expect(devFlagConflict({ ...base, yes: true })).toMatch(/--yes` accepts the worker `--remote-data` reads/u);
            // `--yes` also accepts the linked worker, so it stands without --allow-remote-writes.
            expect(devFlagConflict({ ...base, remoteData: "staging", yes: true })).toBeUndefined();
            expect(devFlagConflict({ ...base, allowRemoteWrites: true, remoteData: "staging", yes: true })).toBeUndefined();
        });

        it("forwards a confirmed --allow-remote-writes to a background daemon as --yes", () => {
            expect.assertions(1);

            const args = daemonArguments({ allowRemoteWrites: true, remoteData: "staging" } as DevOptions);

            expect(args.slice(args.indexOf("--remote-data"))).toStrictEqual(["--remote-data", "staging", "--allow-remote-writes", "--yes"]);
        });

        it("forwards the environment, and the accepted link, to a background daemon", () => {
            expect.assertions(1);

            const args = daemonArguments({ remoteData: "staging" } as DevOptions);

            // The foreground accepted the linked worker before the daemon started, and the daemon cannot ask again.
            expect(args.slice(args.indexOf("--remote-data"))).toStrictEqual(["--remote-data", "staging", "--yes"]);
        });

        it("says in the banner where the shard rows come from", async () => {
            expect.assertions(2);

            const warnings: string[] = [];
            const result = await runDevCommand({
                codegen: false,
                cwd,
                findFreePort: async () => 8787,
                flavor: "wrangler",
                logger: { ...capture().logger, warn: (line) => warnings.push(line) },
                materializeDev: () => {
                    return { cleanup: () => {}, configPath: join(cwd, "wrangler.dev-tmp.jsonc"), remoteBindings: [], withheld: [] };
                },
                remote: true,
                remoteData: "staging",
                startRemoteData: async () => fakeSession(),
                studio: false,
                startWorker: () => {
                    return { exited: Promise.resolve(0), kill: () => {} };
                },
            });

            expect(result.code).toBe(0);
            expect(warnings.some((line) => line.includes("Data:") && line.includes(`LIVE from staging (${DEPLOYED}), read-only`))).toBe(true);
        });

        it("starts a writes proxy for --allow-remote-writes and says so in the banner", async () => {
            expect.assertions(3);

            const warnings: string[] = [];
            const started = vi.fn<NonNullable<Parameters<typeof runDevCommand>[0]["startRemoteData"]>>(async (options) =>
                fakeSession(undefined, true, options.writes === true),
            );
            const result = await runDevCommand({
                codegen: false,
                cwd,
                findFreePort: async () => 8787,
                flavor: "wrangler",
                logger: { ...capture().logger, warn: (line) => warnings.push(line) },
                materializeDev: () => {
                    return { cleanup: () => {}, configPath: join(cwd, "wrangler.dev-tmp.jsonc"), remoteBindings: [], withheld: [] };
                },
                remote: true,
                remoteData: "staging",
                remoteDataAccepted: true,
                remoteDataWrites: true,
                startRemoteData: started,
                studio: false,
                startWorker: () => {
                    return { exited: Promise.resolve(0), kill: () => {} };
                },
            });

            expect(result.code).toBe(0);
            // The handler's acceptance of the linked worker reaches the session, which refuses to start without it.
            expect(started.mock.calls[0]?.[0]).toMatchObject({ acceptLinked: true, environment: "staging", writes: true });
            expect(warnings.some((line) => line.includes("Data:") && line.includes(`LIVE from staging (${DEPLOYED}), writes enabled`))).toBe(true);
        });
    });

    describe("confirming --allow-remote-writes", () => {
        const consent = (overrides: Partial<Parameters<typeof confirmRemoteWrites>[0]>): Parameters<typeof confirmRemoteWrites>[0] => {
            return { environment: "production", interactive: true, logger: capture().logger, prompt: async () => undefined, yes: false, ...overrides };
        };

        it("asks for the environment's name and accepts only that", async () => {
            expect.assertions(3);

            const prompt = vi.fn<(message: string) => Promise<string | undefined>>(async () => "production");

            await expect(confirmRemoteWrites(consent({ prompt }))).resolves.toBeUndefined();
            expect(prompt.mock.calls[0]?.[0]).toMatch(/Type "production"/u);
            await expect(confirmRemoteWrites(consent({ prompt: async () => "y" }))).resolves.toMatch(/not confirmed \(expected "production"\)/u);
        });

        it("refuses without a terminal unless --yes was given", async () => {
            expect.assertions(3);

            const prompt = vi.fn<(message: string) => Promise<string | undefined>>(async () => "production");

            await expect(confirmRemoteWrites(consent({ interactive: false, prompt }))).resolves.toMatch(/pass --yes/u);
            await expect(confirmRemoteWrites(consent({ interactive: false, prompt, yes: true }))).resolves.toBeUndefined();
            expect(prompt).not.toHaveBeenCalled();
        });
    });
});
