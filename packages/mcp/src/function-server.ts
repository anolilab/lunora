import type { FunctionReference, LunoraClient } from "@lunora/client";
import { stableStringify } from "@lunora/wire";
// eslint-disable-next-line sonarjs/deprecation -- the low-level `Server` is the sanctioned choice here, as in `./server`: plain JSON Schema tools with no per-tool zod.
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import pkg from "../package.json";
import { humanApprovalFor } from "./elicitation";
import { coerceArgs } from "./function-args";
import type { FunctionKind, FunctionRoute, FunctionTools } from "./function-tools";
import { functionToolsFromOpenRpc, isWrite } from "./function-tools";
import loadMcpSdk from "./sdk";
import readShardKey from "./shard-key";
import type { OnToolCall } from "./tool-metrics";
import { reportToolCall } from "./tool-metrics";
import { errorFromThrown, errorResult, jsonResultReplacer, ok, okStructured } from "./tool-result";
import type { ToolResult } from "./tool-types";
import { readArgumentsBag } from "./tools";
import type { HumanApproval } from "./write-confirmation";
import { confirmWrite, readConfirmation } from "./write-confirmation";

/**
 * Serve a developer's own Lunora app over MCP: one tool per query, mutation,
 * action and stream, each taking its arguments as a typed JSON Schema.
 *
 * Identity is the caller's, not an admin's. The `token` is the bearer the app
 * already uses for its own RPC calls, so auth and row-level security apply to
 * every tool call exactly as they do to the app. Nothing here calls an
 * `/_lunora/admin/*` route, so this server needs no admin token.
 *
 * The tool list comes from the `openRpcSpec` the app was generated with, so
 * `tools/list` makes no network call. That document exists only when the project
 * sets `apiSpec: "openrpc"` or `"both"`. It can be a resolver that re-reads the
 * document, and the tools then follow a rewrite of it while the server runs.
 */

const SERVER_NAME = "lunora";

interface FunctionMcpServerOptions {
    /**
     * Advertise and allow mutation and action tools. Off by default. A closed write
     * is not listed and is refused at dispatch.
     */
    allowWrites?: boolean;

    /**
     * Confirm a write by asking the person through the client (MCP elicitation) when the
     * client declared that capability, instead of the digest handshake. On for
     * `connectFunctionStdio`, which owns a session; off by default here, and never on a
     * stateless transport. It changes how an allowed write is confirmed, not what is allowed.
     */
    elicitWrites?: boolean;
    fetch?: typeof fetch;
    /** The MCP server name clients show. Defaults to `lunora`. */
    name?: string;

    /**
     * Told when a rewritten document cannot be read or built. The server keeps the tools it
     * last built, so the error is reported here rather than failing the request.
     */
    onReloadError?: (error: unknown) => void;

    /** Told about every finished `tools/call`: the tool, whether it failed and how long it took. See `recordToolCall`. */
    onToolCall?: OnToolCall;

    /**
     * The `openRpcSpec` export of `_generated/openrpc`, or a function returning it. A
     * function is called on every `tools/list` and `tools/call`, so the tools follow a
     * document that codegen rewrites while the server runs. Return the same object
     * while the document is unchanged: a different object rebuilds the tools.
     */
    openRpcSpec: unknown;
    /** The CALLER's bearer. Writes need one: the confirmation digest is keyed by it. */
    token?: string;

    /**
     * The Lunora deployment URL the app talks to. A function is resolved on every
     * call, so a server started before `lunora dev` picks the URL up once it exists.
     * `undefined` means no deployment is running yet, and the call says so.
     */
    url: string | (() => string | undefined);
    version?: string;

    /**
     * The WebSocket class streams open with. Defaults to the global `WebSocket`, which a
     * runtime without one (older Node) lacks, so such a host passes its own here.
     */
    WebSocket?: typeof WebSocket;
}

const reference = (path: string): FunctionReference => {
    return { __lunoraRef: path };
};

/**
 * Shape a function's result for the wire. A declared object output is returned
 * as `structuredContent`, which the SDK checks against the `outputSchema`. A
 * non-object output is wrapped as `{ result }`, because MCP requires an object
 * root. The text block carries the same value either way.
 */
const resultOf = (route: FunctionRoute, value: unknown): ToolResult => {
    if (route.outputMode === "object") {
        // An optional output that returned `undefined` has no object to send, so it goes out as
        // the empty object the output schema admits. Any other value was validated by `applyOutput`.
        if (value === undefined) {
            return { ...ok(value), structuredContent: {} };
        }

        return okStructured(value as Record<string, unknown>);
    }

    if (route.outputMode === "wrapped") {
        return okStructured({ result: value });
    }

    return ok(value);
};

/**
 * The write half: the confirmation, then the call. With `approve` the person is asked
 * and the call runs on their accept. Without it a proposal is returned in place of the
 * call until its digest is confirmed.
 *
 * The proposal carries the arguments as sent. A decoded bigint or ArrayBuffer
 * cannot be canonicalised into the digest, so decoding waits for the gate. The
 * carriers are still checked first, so a malformed value is refused before a
 * proposal is minted.
 */
const runWrite = async (
    client: LunoraClient,
    route: FunctionRoute,
    tool: string,
    input: Record<string, unknown>,
    rawArgs: Record<string, unknown>,
    shardKey: string | undefined,
    signal: AbortSignal | undefined,
    approve: HumanApproval | undefined,
): Promise<ToolResult> => {
    const kind: Extract<FunctionKind, "action" | "mutation"> = route.kind === "action" ? "action" : "mutation";

    coerceArgs(route.argsSchema, rawArgs);

    const confirmation = readConfirmation(input);
    // The route is read again on every call, and a reload can change its schema between the proposal and the confirmation.
    const proposal = {
        args: rawArgs,
        functionPath: route.path,
        idempotencyKey: confirmation.idempotencyKey,
        interpretation: stableStringify(route.argsSchema),
        kind,
        shardKey,
        tool,
    };
    const gate = await confirmWrite(client, proposal, route.sensitiveArgs, {
        approve,
        confirmation,
        // The function is named by the tool, so the second call resends only what the input carries.
        resendFields: ["args", "shardKey", "idempotencyKey"],
    });

    if (gate !== undefined) {
        return gate;
    }

    const args = coerceArgs(route.argsSchema, rawArgs);
    // A sensitive argument travels on a sensitive reference, so the client never queues
    // the call offline. This mirrors the generic write path in `./tools`.
    const target = route.sensitiveArgs.length === 0 ? reference(route.path) : { __lunoraRef: route.path, sensitive: true as const };

    // The client refuses to send a write whose signal is already aborted, which covers an abort
    // during the confirmation handshake. A write already on the wire is not retracted.
    const value =
        kind === "action"
            ? await client.action(target, args, { shardKey, signal })
            : await client.mutation(target, args, { onlineOnly: true, shardKey, signal });

    return resultOf(route, value);
};

/**
 * What a stream call gets from its MCP request. `signal` is the caller's abort, which
 * cancels the stream. `progress` is present only when the request carried a
 * `progressToken`, and it is sent once per chunk with that chunk's index and its JSON text.
 */
interface StreamCallContext {
    /** Asks the person to approve a write. Present only when the server elicits and the client can be asked. */
    approve?: HumanApproval;
    progress?: (chunkIndex: number, chunkJson: string) => Promise<void>;
    signal?: AbortSignal;
}

/**
 * The most chunks one stream call collects. Chunks are held in memory until the stream
 * completes, so an endless stream has to be cut off by count, and by size (below).
 */
const MAX_STREAM_CHUNKS = 10_000;

/**
 * The most JSON text one stream call collects, in characters. A few large chunks can hold as
 * much memory as many small ones, so the count alone does not bound what a call retains.
 */
const MAX_STREAM_BYTES = 16 * 1024 * 1024;

/**
 * The read half of a stream: open it, report each chunk as progress, and return every
 * chunk once it completes. A mid-stream error throws out of the loop, and the caller's
 * `try` turns it into an error result.
 *
 * Breaking out of the loop (a throwing progress send, or the chunk cap) cancels the
 * stream through the iterator's `return()`. A normal completion needs no cancel, because
 * the client sends an `unsubscribe` on cancel and the server already ended the run.
 */
const runStream = async (
    client: LunoraClient,
    route: FunctionRoute,
    args: Record<string, unknown>,
    shardKey: string | undefined,
    context: StreamCallContext,
): Promise<ToolResult> => {
    const streamRef: FunctionReference<"stream"> = { __lunoraRef: route.path };
    // The client's default buffer is smaller than the cap, so a fast stream would fail as
    // backpressure before the cap could report it. One past the cap lets the cap decide.
    const iterable = client.stream(streamRef, args, { maxBuffer: MAX_STREAM_CHUNKS + 1, shardKey });
    const { signal, progress } = context;
    const onAbort = (): void => {
        iterable.cancel();
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    if (signal?.aborted === true) {
        onAbort();
    }

    const chunks: unknown[] = [];
    let collectedLength = 0;
    // Progress is queued in order rather than awaited per chunk. Awaiting let a burst of chunks
    // overflow the client's buffer before the cap was checked, so the caller saw BACKPRESSURE
    // where the documented PAYLOAD_TOO_LARGE belongs. A failed send cancels the stream.
    let sent: Promise<unknown> = Promise.resolve();
    let sendFailure: { error: unknown } | undefined;
    // Set when a cap ends the call: the result is returned without waiting for slow sends, so the
    // ones still queued must not go out for a request that has already been answered.
    let answered = false;
    const queueProgress = (chunkIndex: number, chunkJson: string): void => {
        sent = sent
            .then(() => (sendFailure === undefined && !answered ? progress?.(chunkIndex, chunkJson) : undefined))
            .catch((error: unknown) => {
                sendFailure = { error };
                iterable.cancel();
            });
    };

    try {
        for await (const chunk of iterable) {
            // Refused on the chunk past the cap, so a stream of exactly the cap still completes.
            if (chunks.length === MAX_STREAM_CHUNKS) {
                answered = true;
                iterable.cancel();

                return errorResult(
                    "PAYLOAD_TOO_LARGE",
                    `the stream "${route.path}" yielded more than ${MAX_STREAM_CHUNKS.toString()} chunks, so it was cancelled and no chunks are returned.`,
                );
            }

            // `JSON.stringify` has no text for `undefined`, so it is sent as `null`, as `ok` sends an undefined result.
            const chunkJson = chunk === undefined ? "null" : JSON.stringify(chunk, jsonResultReplacer);
            collectedLength += chunkJson.length;

            if (collectedLength > MAX_STREAM_BYTES) {
                answered = true;
                iterable.cancel();

                return errorResult(
                    "PAYLOAD_TOO_LARGE",
                    `the stream "${route.path}" yielded more than ${MAX_STREAM_BYTES.toString()} characters of JSON, so it was cancelled and no chunks are returned.`,
                );
            }

            chunks.push(chunk);

            if (progress !== undefined) {
                queueProgress(chunks.length - 1, chunkJson);
            }
        }
    } finally {
        signal?.removeEventListener("abort", onAbort);
    }

    await sent;

    if (sendFailure !== undefined) {
        throw sendFailure.error;
    }

    // A cancel ends the iterator as a normal completion, so the chunks are a prefix of the
    // stream, not all of it. Reporting them as the result would present a partial read as complete.
    if (signal?.aborted === true) {
        return errorResult("CANCELLED", `the stream "${route.path}" was cancelled before it completed, after ${chunks.length.toString()} chunk(s).`);
    }

    return ok(chunks);
};

/**
 * Dispatch one tool call. A query runs at once. A stream runs to completion and
 * returns its chunks. A mutation or action passes the same two-step confirmation
 * the generic write tools use, so a model that calls it directly gets a proposal
 * back and runs nothing.
 *
 * Exported so the gate and the handshake can be exercised without a transport.
 */
const callFunctionTool = async (
    client: LunoraClient,
    routes: FunctionTools["routes"],
    name: string,
    input: Record<string, unknown>,
    allowWrites: boolean,
    context: StreamCallContext = {},
): Promise<ToolResult> => {
    const route = routes.get(name);

    if (route === undefined) {
        return errorResult("NOT_FOUND", `unknown tool: ${name}`);
    }

    if (isWrite(route.kind) && !allowWrites) {
        return errorResult("FORBIDDEN", `tool "${name}" is disabled: this MCP server is read-only. Enable writes with allowWrites.`);
    }

    try {
        const rawArgs = readArgumentsBag(input["args"]);
        const shardKey = readShardKey(input);

        if (route.kind === "query") {
            return resultOf(route, await client.query(reference(route.path), coerceArgs(route.argsSchema, rawArgs), { shardKey, signal: context.signal }));
        }

        if (route.kind === "stream") {
            return await runStream(client, route, coerceArgs(route.argsSchema, rawArgs), shardKey, context);
        }

        return await runWrite(client, route, name, input, rawArgs, shardKey, context.signal, context.approve);
    } catch (error: unknown) {
        if (context.signal?.aborted === true) {
            return errorResult("CANCELLED", `the call to "${name}" was cancelled before it completed. A write already sent is not undone.`);
        }

        return errorFromThrown(error);
    }
};

/** One deployment client, with the calls that are still using it. */
interface ClientEntry {
    calls: number;
    client: LunoraClient;
    url: string;
}

/** A call's hold on a client. `done` releases it, and it is safe to call more than once. */
interface ClientLease {
    client: LunoraClient;
    done: () => void;
}

/**
 * The client for the deployment the server should call now. It is built when a call
 * first sees a URL, and rebuilt when the URL moves. The bearer is set on both the HTTP
 * client and the WebSocket one, because a stream authenticates through the latter.
 * `release` closes every cached client, which ends any stream socket they opened.
 */
const clientFor = (options: FunctionMcpServerOptions): { acquire: () => Promise<ClientLease | undefined>; release: () => void } => {
    let current: ClientEntry | undefined;
    // Clients replaced or dropped while calls still use them. Each closes once its last call ends.
    const retiring = new Set<ClientEntry>();

    const closeWhenIdle = (entry: ClientEntry): void => {
        if (entry.calls === 0 && retiring.delete(entry)) {
            entry.client.close();
        }
    };

    const retire = (entry: ClientEntry): void => {
        retiring.add(entry);
        closeWhenIdle(entry);
    };

    // The server is closing: every client closes now, whatever calls are still on it.
    const retireCurrent = (): void => {
        if (current !== undefined) {
            retire(current);
            current = undefined;
        }
    };

    const release = (): void => {
        retireCurrent();

        for (const entry of retiring) {
            retiring.delete(entry);
            entry.client.close();
        }
    };

    const acquire = async (): Promise<ClientLease | undefined> => {
        const url = typeof options.url === "function" ? options.url() : options.url;

        // A URL that returns later gets a fresh client, even when it is the same string.
        if (url === undefined || url.length === 0) {
            retireCurrent();

            return undefined;
        }

        // Loaded on the first call, not at module scope, so a Worker that mounts this server keeps the client out of
        // its startup graph. Everything below the await is synchronous, so two first calls cannot each build one.
        const { LunoraClient: Client } = await import("@lunora/client");

        if (current?.url !== url) {
            retireCurrent();

            const client = new Client({ fetch: options.fetch, url, WebSocket: options.WebSocket });

            if (options.token !== undefined) {
                // A static credential the server holds for its calls: the identity is the holder's, not a user's.
                client.setAuthToken(options.token, "mcp");
                client.setWsToken(options.token);
            }

            current = { calls: 0, client, url };
        }

        const entry = current;

        entry.calls += 1;

        let held = true;

        return {
            client: entry.client,
            done: (): void => {
                if (held) {
                    held = false;
                    entry.calls -= 1;
                    closeWhenIdle(entry);
                }
            },
        };
    };

    return { acquire, release };
};

/**
 * Build an MCP `Server` with one tool per function in `openRpcSpec`. Transport
 * agnostic: call `.connect(transport)` yourself.
 *
 * Rejects when the document is malformed or two functions share a tool name, so a
 * bad integration fails where the server is built rather than on the first call.
 * Async because it loads the MCP SDK (see `./sdk`); the document is checked first,
 * so a malformed one is reported without loading it.
 */
// eslint-disable-next-line sonarjs/deprecation -- see the `Server` import above.
const createFunctionMcpServer = async (options: FunctionMcpServerOptions): Promise<Server> => {
    const allowWrites = options.allowWrites ?? false;
    const resolveSpec = (): unknown => (typeof options.openRpcSpec === "function" ? (options.openRpcSpec as () => unknown)() : options.openRpcSpec);
    const buildTools = (spec: unknown): { spec: unknown; tools: FunctionTools } => {
        return { spec, tools: functionToolsFromOpenRpc(spec, { allowWrites }) };
    };
    let served = buildTools(resolveSpec());
    const { CallToolRequestSchema, ListToolsRequestSchema, Server } = await loadMcpSdk();
    const { acquire, release } = clientFor(options);
    const server = new Server(
        { name: options.name ?? SERVER_NAME, version: options.version ?? pkg.version },
        { capabilities: { tools: { listChanged: true } } },
    );

    // A bad rewrite is not an outage: the tools last built keep answering, and a document that
    // failed to build is recorded so it is not rebuilt until it changes again.
    const toolsNow = (): FunctionTools => {
        let spec: unknown;

        try {
            spec = resolveSpec();
        } catch (error: unknown) {
            options.onReloadError?.(error);

            return served.tools;
        }

        if (spec !== served.spec) {
            try {
                served = buildTools(spec);
                // The client's tool list is stale now, and it is told so rather than left to notice it.
                server.sendToolListChanged().catch(() => undefined);
            } catch (error: unknown) {
                options.onReloadError?.(error);
                served = { spec, tools: served.tools };
            }
        }

        return served.tools;
    };
    // `serveStateless` closes the server after every request, and the SDK has no hook on
    // close that a caller does not already own (`onclose` is set by the CLI). So the
    // cached client is released by wrapping `close`.
    const closeServer = server.close.bind(server);

    server.close = async (): Promise<void> => {
        release();
        await closeServer();
    };

    server.setRequestHandler(ListToolsRequestSchema, () => {
        return { tools: [...toolsNow().definitions] };
    });

    server.setRequestHandler(CallToolRequestSchema, async (request, extra): Promise<CallToolResult> => {
        const tool = toolsNow().routes.has(request.params.name) ? request.params.name : undefined;

        return reportToolCall(options.onToolCall, tool, async (): Promise<CallToolResult> => {
            let lease: ClientLease | undefined;

            try {
                lease = await acquire();
            } catch (error: unknown) {
                // A URL resolver that throws is a failed call, not a failed request.
                return errorFromThrown(error);
            }

            if (lease === undefined) {
                return errorResult(
                    "SERVICE_UNAVAILABLE",
                    "no Lunora deployment URL is available yet. Start `lunora dev` or set the deployment URL, then call the tool again.",
                );
            }

            const { progressToken } = extra._meta ?? {};
            const approve = humanApprovalFor(server, extra, options.elicitWrites === true);
            const context: StreamCallContext = {
                signal: extra.signal,
                ...(approve === undefined ? {} : { approve }),
                ...(progressToken === undefined
                    ? {}
                    : {
                          progress: async (chunkIndex: number, chunkJson: string): Promise<void> => {
                              await extra.sendNotification({
                                  method: "notifications/progress",
                                  params: { message: chunkJson, progress: chunkIndex, progressToken },
                              });
                          },
                      }),
            };

            // The lease keeps the client open until this call ends, even if the URL moves on meanwhile.
            try {
                return await callFunctionTool(lease.client, toolsNow().routes, request.params.name, request.params.arguments ?? {}, allowWrites, context);
            } finally {
                lease.done();
            }
        });
    });

    return server;
};

export type { FunctionMcpServerOptions };
export { callFunctionTool, createFunctionMcpServer, MAX_STREAM_CHUNKS };
