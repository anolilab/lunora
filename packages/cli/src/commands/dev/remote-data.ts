/**
 * `lunora dev --remote-data <env>` (plan 798): the session's loopback proxy between the local shards and the
 * deployed worker they follow.
 *
 * A local shard posts follow frames (`replica_bootstrap`, `replica_pull`) here with the per-session key; this
 * process adds the deployed admin bearer and posts them as `__lunora_admin__:replicaFrame` to the deployed worker's
 * `/_lunora/rpc`. The token therefore stays in this process: the worker, its temp config and `.dev.vars` never
 * hold it. The proxy forwards those two frames and nothing else, so it cannot be used to write.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readdirSync, rmSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:http";

import { isProcessAlive } from "@lunora/config";
import { join } from "@visulima/path";

import { REMOTE_DATA_ENVIRONMENT_VAR, REMOTE_DATA_KEY_VAR, REMOTE_DATA_PROXY_VAR } from "../../../../../shared/remote-data-env";
import type { DeployedSource } from "../../util/deployed-source";
import { resolveDeployedSource } from "../../util/deployed-source";
import type { Logger } from "../../util/logger";

/** Largest frame request a shard sends: a type, a cursor and a shard key. */
const MAX_FRAME_BYTES = 16 * 1024;

const REPLICA_FRAME_OP = "__lunora_admin__:replicaFrame";

/**
 * How long the deployed worker gets to answer one frame. Shorter than the shard's own limit on the whole hop
 * (`REMOTE_DATA_FRAME_TIMEOUT_MS` in `@lunora/shard-engine`), so the shard hears this answer, which names the cause.
 */
const UPSTREAM_TIMEOUT_MS = 25_000;

interface RemoteDataSession {
    /** Where a dev server that runs the shard worker confirms it wired the vars and the mirror (same key as frames). */
    ackUrl: string;
    /** Stop the proxy and delete the mirror. Idempotent. */
    close: () => Promise<void>;
    environment: string;
    /** The deployed worker's origin, for the banner. */
    origin: string;
    /** The wrangler persistence directory the mirror lives in, apart from the project's local state. */
    persistDirectory: string;
    /** The worker vars the shards read (see `shared/remote-data-env.ts`). */
    vars: Record<string, string>;
    /** Resolves `true` once a dev server confirmed the wiring at `ackUrl`, `false` when `deadlineMs` passes first. */
    waitForAck: (deadlineMs: number) => Promise<boolean>;
}

interface RemoteDataSessionOptions {
    cwd: string;
    environment: string;
    /** Injection seam for tests — the request to the deployed worker. */
    fetchImpl?: typeof fetch;
    logger: Logger;
}

type ProxyFrame = { sinceSeq: number; type: "replica_pull" } | { type: "replica_bootstrap" };

/** A follow frame, from untrusted JSON, or `undefined` for anything else. */
const parseFrame = (raw: unknown): ProxyFrame | undefined => {
    const frame = raw as { sinceSeq?: unknown; type?: unknown } | null | undefined;

    if (frame?.type === "replica_bootstrap") {
        return { type: "replica_bootstrap" };
    }

    if (frame?.type === "replica_pull" && typeof frame.sinceSeq === "number" && Number.isSafeInteger(frame.sinceSeq) && frame.sinceSeq >= 0) {
        return { sinceSeq: frame.sinceSeq, type: "replica_pull" };
    }

    return undefined;
};

const sendJson = (response: ServerResponse, status: number, body: unknown): void => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
};

const refuse = (response: ServerResponse, status: number, message: string): void => {
    sendJson(response, status, { error: { code: status === 403 ? "FORBIDDEN" : "BAD_REQUEST", message } });
};

const readBody = async (request: IncomingMessage): Promise<string | undefined> => {
    const chunks: Buffer[] = [];
    let size = 0;

    for await (const chunk of request) {
        size += (chunk as Buffer).length;

        if (size > MAX_FRAME_BYTES) {
            return undefined;
        }

        chunks.push(chunk as Buffer);
    }

    return Buffer.concat(chunks).toString("utf8");
};

const keyMatches = (header: string | undefined, key: string): boolean => {
    const expected = Buffer.from(`Bearer ${key}`);
    const given = Buffer.from(header ?? "");

    return given.length === expected.length && timingSafeEqual(given, expected);
};

const UNSAFE_DIRECTORY_CHARACTER = /[^\w.-]/gu;
const LEADING_DOT = /^\./u;
const PROCESS_DIRECTORY = /^\d+$/u;

const remoteDataEnvironmentDirectory = (cwd: string, environment: string): string =>
    join(cwd, ".lunora", "remote-data", environment.replaceAll(UNSAFE_DIRECTORY_CHARACTER, "_").replace(LEADING_DOT, "_"));

/**
 * The directory a session's mirror persists in: per environment and per `lunora dev` process, under the gitignored
 * `.lunora/`. Per process, because a second launch that loses the race for the checkout has already started its
 * session by then, and a shared directory would be deleted under the winner's running worker. It is deleted
 * recursively, so the environment's name must stay one child of `remote-data/`: a leading dot is replaced too, or an
 * environment linked as `..` would name `.lunora` itself.
 */
const remoteDataPersistDirectory = (cwd: string, environment: string, pid: number = process.pid): string =>
    join(remoteDataEnvironmentDirectory(cwd, environment), String(pid));

/** Remove the mirrors of sessions whose process is gone (a crash skips `close()`), leaving every live one alone. */
const removeOrphanedMirrors = (cwd: string, environment: string): void => {
    const directory = remoteDataEnvironmentDirectory(cwd, environment);
    let entries: string[];

    try {
        entries = readdirSync(directory);
    } catch {
        return;
    }

    for (const entry of entries) {
        if (!PROCESS_DIRECTORY.test(entry) || !isProcessAlive(Number(entry))) {
            rmSync(join(directory, entry), { force: true, recursive: true });
        }
    }
};

/** Count what a frame's answer carried, for the terminal line. The answer is wire-encoded, which leaves array lengths alone. */
const describeAnswer = (frame: ProxyFrame, result: unknown): string | undefined => {
    const body = result as { changes?: unknown[]; rows?: unknown[]; truncated?: boolean } | undefined;

    if (frame.type === "replica_bootstrap") {
        return body?.truncated === true ? "too large to copy" : `copied ${String(body?.rows?.length ?? 0)} rows`;
    }

    const changes = body?.changes?.length ?? 0;

    return changes === 0 ? undefined : `+${String(changes)} changes`;
};

const FOREIGN_CALLER = "this proxy serves only the lunora dev session that started it";

/** The frame a request asks to forward, or the refusal to answer it with. */
const acceptFrame = async (request: IncomingMessage, key: string): Promise<{ frame: ProxyFrame; shardKey: string } | { message: string; status: number }> => {
    if (request.method !== "POST" || request.url !== "/frame") {
        return { message: "not found", status: 404 };
    }

    if (!keyMatches(request.headers.authorization, key)) {
        return { message: FOREIGN_CALLER, status: 403 };
    }

    const text = await readBody(request);
    let parsed: { frame?: unknown; shardKey?: unknown } | undefined;

    try {
        parsed = text === undefined ? undefined : (JSON.parse(text) as { frame?: unknown; shardKey?: unknown });
    } catch {
        parsed = undefined;
    }

    const frame = parseFrame(parsed?.frame);
    const shardKey = parsed?.shardKey;

    if (frame === undefined || typeof shardKey !== "string" || shardKey === "" || shardKey.length > 512) {
        return { message: "expected { frame: replica_bootstrap | replica_pull, shardKey }", status: 400 };
    }

    return { frame, shardKey };
};

/** Answer the dev server's confirmation that it wired the session into the worker; `false` for any other request. */
const answeredAck = (request: IncomingMessage, response: ServerResponse, context: { acknowledge: () => void; key: string }): boolean => {
    if (request.method !== "POST" || request.url !== "/ack") {
        return false;
    }

    if (keyMatches(request.headers.authorization, context.key)) {
        context.acknowledge();
        response.writeHead(204);
        response.end();
    } else {
        refuse(response, 403, FOREIGN_CALLER);
    }

    return true;
};

type UpstreamBody = { error?: { code?: unknown; message?: unknown }; result?: unknown };

/** Post one frame to the deployed worker and read its answer, or say why it got none. */
const forwardFrame = async (
    fetchImpl: typeof fetch,
    source: DeployedSource,
    frame: ProxyFrame,
    shardKey: string,
): Promise<{ body: UpstreamBody | undefined; ok: boolean; status: number } | { failed: { message: string; status: number } }> => {
    // A timer rather than `AbortSignal.timeout`, whose clock a test cannot drive.
    const controller = new AbortController();
    const timer = setTimeout(() => {
        controller.abort();
    }, UPSTREAM_TIMEOUT_MS);

    try {
        const upstream = await fetchImpl(`${source.baseUrl}/_lunora/rpc`, {
            body: JSON.stringify({ args: { frame }, functionPath: REPLICA_FRAME_OP, shardKey }),
            headers: { authorization: `Bearer ${source.token}`, "content-type": "application/json" },
            method: "POST",
            signal: controller.signal,
        });
        // Inside the deadline: a worker that sends its headers and then stalls would otherwise hold this request
        // open with no timer at all, long after the shard that asked has given up on it.
        const body = (await upstream.json().catch(() => undefined)) as UpstreamBody | undefined;

        if (controller.signal.aborted) {
            throw controller.signal.reason;
        }

        return { body, ok: upstream.ok, status: upstream.status };
    } catch (error) {
        if (controller.signal.aborted) {
            return { failed: { message: `${source.baseUrl} did not answer within ${String(UPSTREAM_TIMEOUT_MS / 1000)}s`, status: 504 } };
        }

        return { failed: { message: `could not reach ${source.baseUrl}: ${error instanceof Error ? error.message : String(error)}`, status: 502 } };
    } finally {
        clearTimeout(timer);
    }
};

const createProxyHandler =
    (context: { acknowledge: () => void; environment: string; fetchImpl: typeof fetch; key: string; logger: Logger; source: DeployedSource }) =>
    async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
        const { environment, fetchImpl, key, logger, source } = context;

        if (answeredAck(request, response, context)) {
            return;
        }

        const accepted = await acceptFrame(request, key);

        if ("status" in accepted) {
            refuse(response, accepted.status, accepted.message);

            return;
        }

        const { frame, shardKey } = accepted;
        const upstream = await forwardFrame(fetchImpl, source, frame, shardKey);

        if ("failed" in upstream) {
            logger.warn(`remote-data[${environment}] shard ${shardKey}: ${upstream.failed.message}`);
            sendJson(response, upstream.failed.status, { error: { code: "REMOTE_DATA_UNAVAILABLE", message: upstream.failed.message } });

            return;
        }

        const { body } = upstream;

        if (!upstream.ok || body === undefined || !("result" in body)) {
            const code = typeof body?.error?.code === "string" ? body.error.code : "REMOTE_DATA_UNAVAILABLE";
            const message = typeof body?.error?.message === "string" ? body.error.message : `HTTP ${String(upstream.status)}`;

            logger.warn(`remote-data[${environment}] shard ${shardKey}: ${code}: ${message}`);
            sendJson(response, upstream.ok ? 502 : upstream.status, { error: { code, message } });

            return;
        }

        const described = describeAnswer(frame, body.result);

        if (described !== undefined) {
            logger.info(`remote-data[${environment}] shard ${shardKey}: ${described}`);
        }

        sendJson(response, 200, body.result);
    };

/**
 * Resolve the deployed source, clear the mirror directory and start the proxy. Throws, with the reason already
 * logged, when the environment cannot be read.
 */
const startRemoteDataSession = async (options: RemoteDataSessionOptions): Promise<RemoteDataSession> => {
    const { cwd, environment, logger } = options;
    const source = resolveDeployedSource({ command: "dev", cwd, environment, flag: "--remote-data", logger });

    if ("error" in source) {
        throw new Error(source.error);
    }

    // A fresh copy every session: a follow position left by an earlier one may belong to a timeline the deployed shard
    // no longer has, and deployed rows should not outlive the session that needed them.
    const persistDirectory = remoteDataPersistDirectory(cwd, environment);

    removeOrphanedMirrors(cwd, environment);
    rmSync(persistDirectory, { force: true, recursive: true });

    const key = randomBytes(32).toString("base64url");
    let acknowledge: () => void = () => {};
    const acknowledged = new Promise<true>((resolve) => {
        acknowledge = () => {
            resolve(true);
        };
    });
    const handler = createProxyHandler({ acknowledge, environment, fetchImpl: options.fetchImpl ?? fetch, key, logger, source });
    const server = createServer((request, response) => {
        handler(request, response).catch((error: unknown) => {
            sendJson(response, 500, { error: { code: "REMOTE_DATA_UNAVAILABLE", message: error instanceof Error ? error.message : String(error) } });
        });
    });

    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
            server.off("error", reject);
            resolve();
        });
    });

    const { port } = server.address() as { port: number };
    let closed = false;

    const origin = `http://127.0.0.1:${String(port)}`;

    return {
        ackUrl: `${origin}/ack`,
        close: async () => {
            if (closed) {
                return;
            }

            closed = true;
            // Before the first await: the dev teardown cannot await this, and the process exits right after it.
            rmSync(persistDirectory, { force: true, recursive: true });
            await new Promise<void>((resolve) => {
                server.close(() => {
                    resolve();
                });
                server.closeAllConnections();
            });
        },
        environment,
        origin: source.baseUrl,
        persistDirectory,
        vars: {
            [REMOTE_DATA_ENVIRONMENT_VAR]: environment,
            [REMOTE_DATA_KEY_VAR]: key,
            [REMOTE_DATA_PROXY_VAR]: `${origin}/frame`,
        },
        waitForAck: async (deadlineMs) => {
            let timer: NodeJS.Timeout | undefined;
            const expired = new Promise<false>((resolve) => {
                timer = setTimeout(() => {
                    resolve(false);
                }, deadlineMs);
                // A dev server that exited first must not hold the process open until the deadline.
                timer.unref();
            });

            try {
                return await Promise.race([acknowledged, expired]);
            } finally {
                clearTimeout(timer);
            }
        },
    };
};

export type { RemoteDataSession, RemoteDataSessionOptions };
export { remoteDataPersistDirectory, startRemoteDataSession };
