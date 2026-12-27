/**
 * x402-gated (paid) MCP tools, exported from the package root.
 *
 * A Lunora app authors its own MCP tools and prices some of them in USDC. Free
 * `tool()` and `paidTool()` registrations coexist on one server (mirroring
 * Cloudflare's `withX402(server, config)`). The server is served over
 * Streamable HTTP (paid tools require an HTTP boundary — an HTTP request can
 * carry `PAYMENT-SIGNATURE`, which stdio cannot), and each `tools/call` for a
 * **paid** tool is gated by the Phase-1 charge middleware: unpaid → `402` +
 * `PAYMENT-REQUIRED`; verified → settle, dispatch, attach `PAYMENT-RESPONSE`
 * (the x402 v2 names — v1's `X-PAYMENT` is not read, and earns a fresh `402`).
 *
 * A call the transport would reject anyway (wrong Accept or Content-Type, a
 * malformed or id-less JSON-RPC message, an unsupported protocol version) is
 * answered with the transport's own error BEFORE the paywall, so it is never
 * charged. So is a call whose `arguments` fail the tool's own `inputSchema`: the
 * same compiled validator that guards the handler at dispatch runs first, and its
 * `isError` result is returned without a charge.
 *
 * Settlement then precedes dispatch (x402's `settleBeforeHandler` default, which
 * this module does not override), so a VALID call whose handler throws or
 * returns `isError` has already been paid for — which is why a throwing handler
 * returns an `isError` result rather than a JSON-RPC protocol error the client
 * may not surface. Nothing refunds that payment automatically: settlement is
 * final on-chain, so a refund the app decides it owes is paid out of band, keyed
 * on the settlement transaction in the `onReceipt` receipt. A check the handler
 * makes that the schema could express belongs in the schema, for that reason.
 *
 * ```ts
 * const mcp = createPaidMcpServer({
 *   charge: { facilitator: { url: "https://facilitator.example/x402" }, network: "base", recipient: { evm: env.PAYOUT } },
 * });
 * mcp.tool({ name: "ping", description: "health check", inputSchema: { properties: {}, type: "object" } }, () => text("pong"));
 * mcp.paidTool(
 *   { name: "premium_report", description: "the paid report", inputSchema: { properties: {}, type: "object" }, price: "$0.05" },
 *   async () => text(await buildReport()),
 * );
 * export default { fetch: mcp.fetchHandler };
 * ```
 *
 * `fetchHandler` takes the Worker's `(request, env, ctx)` triple, so mounting it
 * as the default export above is all that is needed — it forwards `ctx.waitUntil`
 * to the charge middleware, which is what keeps an `onReceipt` sink alive past
 * the response. Call it with a bare `Request` and a settled payment's receipt is
 * cancelled at isolate teardown while the money has already moved on-chain.
 */
import { LunoraError } from "@lunora/errors";
// eslint-disable-next-line sonarjs/deprecation -- the SDK deprecates the low-level `Server` but sanctions it for advanced use; it serves our plain-JSON-Schema tools without McpServer's per-tool zod dependency
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import type { JsonSchemaValidator } from "@modelcontextprotocol/sdk/validation";
import type { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";

import { memoizePromise } from "../../../shared/promise-memo";
import loadMcpSdk from "./sdk";
import { readScreenedBody, serveStateless } from "./serve-stateless";
import callToolName from "./tool-call";
import type { OnToolCall } from "./tool-metrics";
import { reportToolCall } from "./tool-metrics";
import { errorFromThrown, errorResult } from "./tool-result";
import type { ToolAnnotations, ToolInputSchema, ToolResult } from "./tool-types";

/** A tool handler: receives the call's `arguments` bag, returns an MCP tool result. */

/**
 * The x402 vocabulary this module needs, declared here rather than imported.
 *
 * The x402 package is an optional peer, and a type import from its `charge`
 * entry puts its `.d.ts` back into this package's build graph:
 * a consumer that never installs x402 never builds it either, so the dts bundler
 * looks for a `dist/` that does not exist and fails. That is not hypothetical —
 * it broke the docs site build, which runs a filtered build over the docs app and its dependency closure
 * and therefore never builds x402.
 *
 * Declaring them locally is safe because this module never *inspects* a charge
 * config; it forwards it whole to `createChargeMiddleware`. The index signature
 * keeps a real charge config assignable as x402 grows fields.
 */

/** Mirrors x402's `X402Price` — a decimal string like `"$0.05"`, or a number. */
type X402Price = number | string;

/** Mirrors x402's charge config with the per-tool price omitted. */
interface X402ChargeSettings {
    /** Facilitator that verifies and settles payments. */
    readonly facilitator: { readonly headers?: Record<string, string>; readonly url: string };
    /** Network this resource settles on. */
    readonly network: string;
    /** Everything else x402 accepts, forwarded untouched. */
    readonly [key: string]: unknown;

    /** Payout wallet(s), per network family. */
    readonly recipient: { readonly evm?: string; readonly svm?: string };
}

/** Mirrors x402's `ChargeHandlerDeps` — the per-request platform seams `handle` uses. */
interface ChargeHandlerDeps {
    /** Keeps the `onReceipt` sink alive past the response — the request's `ctx.waitUntil`. */
    readonly waitUntil: (promise: Promise<unknown>) => void;
}

/** Mirrors `ChargeMiddleware` — the one method this module calls. */
interface ChargeMiddleware {
    handle: (request: Request, runHandler: () => Promise<Response>, deps?: ChargeHandlerDeps) => Promise<Response>;
}

/** The factory `@lunora/x402/charge` exports, as this module uses it. */
type CreateChargeMiddleware = (config: X402ChargeSettings & { price: X402Price }, context: { resource: string }) => Promise<ChargeMiddleware>;

type ToolHandler = (arguments_: Record<string, unknown>) => Promise<ToolResult> | ToolResult;

/** Registration shape for a free tool. */
interface RegisterToolOptions {
    /** MCP tool annotations. Required: a paid tool declares its access the same as every other tool. */
    annotations: ToolAnnotations;
    /** Human/model-facing description of what the tool does. */
    description: string;
    /** JSON-Schema object describing the tool's arguments. */
    inputSchema: ToolInputSchema;
    /** Unique tool name (the MCP `tools/call` `name`). */
    name: string;
}

/** Registration shape for a paid tool: a {@link RegisterToolOptions} plus its USD price. */
interface RegisterPaidToolOptions extends RegisterToolOptions {
    /** USD price per call (e.g. `"$0.05"`), charged via x402 before dispatch. */
    price: X402Price;
}

/** x402 settlement vocabulary shared by every paid tool (network, recipient, facilitator); price is per-tool. */
type PaidMcpChargeConfig = X402ChargeSettings;

/** Config for `createPaidMcpServer`. */
interface PaidMcpServerConfig {
    /** The worker-level x402 charge config; each paid tool supplies only its own `price`. */
    charge: PaidMcpChargeConfig;

    /**
     * Largest accepted request body, in bytes — enforced while the body streams
     * in, not after it is buffered. Defaults to `DEFAULT_MAX_REQUEST_BYTES`
     * (128 KiB), which a value that is not a non-negative safe integer also
     * falls back to.
     */
    maxRequestBytes?: number;

    /**
     * Told about every finished `tools/call`: the tool, whether it failed and how long it took. A
     * call refused before dispatch, such as an unpaid one, is not reported. See `recordToolCall`.
     */
    onToolCall?: OnToolCall;
    /** Name/version advertised in the MCP `initialize` handshake. Defaults to `lunora-paid-mcp`. */
    serverInfo?: { name: string; version: string };
}

/**
 * The Worker execution context, as this module reads it: only `waitUntil`, and
 * structurally, so the package takes no `@cloudflare/workers-types` dependency.
 */
interface PaidMcpExecutionContext {
    waitUntil?: (promise: Promise<unknown>) => void;
}

/**
 * The paid server's fetch handler.
 *
 * Unlike the free `McpFetchHandler` it takes the Worker's full
 * `(request, env, ctx)` triple — the shape `export default { fetch }` is called
 * with — because the x402 receipt sink NEEDS `ctx.waitUntil`: work that is
 * neither awaited into the response nor registered with it is cancelled when the
 * request ends, so an async `onReceipt` (inserting the settled payment into a
 * durable table) frequently never runs while the money has already moved
 * on-chain. `env` is accepted and ignored so the handler drops straight into the
 * default export; both are optional, so a non-Workers caller may still invoke it
 * with a bare `Request` (the middleware then simply sees no `waitUntil`).
 */
type PaidMcpFetchHandler = (request: Request, env?: unknown, context?: PaidMcpExecutionContext) => Promise<Response>;

/** A paid MCP server: register free/paid tools, then serve over Streamable HTTP. */
interface PaidMcpServer {
    /** The Streamable-HTTP fetch handler; gates each paid `tools/call` behind x402. */
    readonly fetchHandler: PaidMcpFetchHandler;
    /** Register a **paid** tool: its dispatch runs the x402 charge middleware first. */
    paidTool: (options: RegisterPaidToolOptions, handler: ToolHandler) => void;
    /** Register a **free** tool (coexists with paid tools on the same server). */
    tool: (options: RegisterToolOptions, handler: ToolHandler) => void;
}

/** A registered tool: its advertised definition plus the dispatch handler. */
interface RegisteredTool {
    definition: Tool;
    handler: ToolHandler;
}

/**
 * Each tool's compiled `inputSchema`, built on its first call, not at
 * registration: registering runs at module scope, and the compiler is part of
 * the MCP SDK. Per tool, so a schema that fails to compile fails only its own calls.
 */
const compiledSchemas = new WeakMap<RegisteredTool, JsonSchemaValidator<Record<string, unknown>>>();

/**
 * The SDK's eval-free JSON Schema provider. Its Ajv default compiles schemas
 * with `new Function`, which workerd refuses — this one runs on Workers.
 */
let schemaValidator: CfWorkerJsonSchemaValidator | undefined;

const getSchemaValidator = async (): Promise<CfWorkerJsonSchemaValidator> => {
    if (schemaValidator === undefined) {
        const { CfWorkerJsonSchemaValidator: Validator } = await import("@modelcontextprotocol/sdk/validation/cfworker");

        schemaValidator ??= new Validator();
    }

    return schemaValidator;
};

/**
 * The `isError` result for a call whose arguments fail the tool's
 * `inputSchema`, or `undefined` when they pass. The ONE check both the
 * pre-charge dry run and the real dispatch apply, so they cannot disagree.
 */
const argumentsRejection = async (entry: RegisteredTool, name: string, arguments_: Record<string, unknown>): Promise<CallToolResult | undefined> => {
    let validate = compiledSchemas.get(entry);

    if (validate === undefined) {
        const validator = await getSchemaValidator();

        validate = validator.getValidator(entry.definition.inputSchema);
        compiledSchemas.set(entry, validate);
    }

    const result = validate(arguments_);

    return result.valid ? undefined : errorResult("BAD_REQUEST", `invalid arguments for tool "${name}": ${result.errorMessage}`);
};

/** Default server identity when the caller doesn't supply one. */

/**
 * Load the x402 charge factory on first use.
 *
 * `@lunora/x402` is an OPTIONAL peer dependency, kept behind a dynamic import so
 * it stays out of the module graph until a paid tool is actually priced. A
 * static import would put its dependency tree — viem, the Solana kit, the x402
 * packages, tens of megabytes — into every install of every consumer of this
 * package, including `@lunora/cli`, which never charges for anything. A missing
 * install is reported as the actionable "install this" rather than as a bare
 * module-resolution failure.
 */
const loadChargeMiddleware = async (): Promise<CreateChargeMiddleware> => {
    try {
        // Cast at this one boundary: the module is resolved at runtime only, so
        // its real types are deliberately absent from this build.
        const loaded = (await import("@lunora/x402/charge")) as unknown as { createChargeMiddleware: CreateChargeMiddleware };

        return loaded.createChargeMiddleware;
    } catch (error: unknown) {
        throw new LunoraError(
            "INTERNAL",
            `paid MCP tools need the optional peer "@lunora/x402" — install it alongside @lunora/mcp to charge for tools (${error instanceof Error ? error.message : String(error)})`,
        );
    }
};

const DEFAULT_SERVER_INFO = { name: "lunora-paid-mcp", version: "0.0.0" } as const;

/**
 * Refuse a JSON-RPC batch that references a paid tool. A single HTTP request
 * carries at most one `PAYMENT-SIGNATURE`, so it can't settle several priced calls;
 * rather than let a batched paid call slip through unpaid we fail closed. MCP
 * 2025-06-18 removed JSON-RPC batching, so this is a defensive belt.
 */
const refuseBatch = (): Response =>
    Response.json({ error: "A JSON-RPC batch may not reference a paid MCP tool; send paid tools/call requests individually." }, { status: 400 });

/**
 * The response the MCP transport would give `request` WITHOUT ever reaching the
 * `tools/call` handler for `name`, or `undefined` when it would reach it.
 *
 * Runs the request through the real SDK transport against a throwaway server
 * whose only handler records that it was reached. Everything the transport and
 * the SDK `Server` refuse before a tool runs — a missing `text/event-stream` in
 * Accept (406), a non-JSON Content-Type (415), a malformed JSON-RPC envelope or
 * an unsupported `mcp-protocol-version` (400), a notification with no id (202),
 * invalid `tools/call` params, arguments that fail the tool's `inputSchema` —
 * comes back as the transport's own response,
 * because it IS the transport's own response. A hand-copied list of those checks
 * would drift from the SDK on its next release; this cannot.
 *
 * Side-effect free: the stub handler replaces every tool, and the body is the
 * already-parsed one, so the real dispatch after payment re-reads nothing.
 */
const transportRejection = async (
    request: Request,
    parsedBody: unknown,
    name: string,
    entry: RegisteredTool,
    maxRequestBytes: number | undefined,
): Promise<Response | undefined> => {
    // An object, not a `let`: the flag is flipped inside a callback, which flow
    // analysis cannot see, so a bare boolean reads as always-false here.
    const handler = { reached: false };
    const { CallToolRequestSchema, Server } = await loadMcpSdk();
    const probe = new Server({ name: "lunora-paid-mcp-preflight", version: "0.0.0" }, { capabilities: { tools: {} } });

    probe.setRequestHandler(CallToolRequestSchema, async (call): Promise<CallToolResult> => {
        // The arguments the SDK parsed out of the envelope, checked by the same
        // validator dispatch runs — a rejection here is answered unpaid.
        const rejection = await argumentsRejection(entry, name, call.params.arguments ?? {});

        handler.reached = rejection === undefined && call.params.name === name;

        return rejection ?? { content: [] };
    });

    const response = await serveStateless(probe, request, { maxRequestBytes, parsedBody });

    return handler.reached ? undefined : response;
};

/**
 * Create a paid MCP server. Register free tools with `tool()` and priced tools
 * with `paidTool()` (they coexist), then serve `fetchHandler` over HTTP.
 *
 * The server is **stateless**: `fetchHandler` builds a fresh `Server` per
 * request (reading the live tool registry), so tools registered before the
 * first request are all visible. Each priced tool memoises one initialised
 * `ChargeMiddleware` (keyed by tool name, baking that tool's price and naming
 * the tool as the challenge `resource`); a failed init is not cached, so a
 * transient facilitator outage retries on the next call.
 */
const createPaidMcpServer = (config: PaidMcpServerConfig): PaidMcpServer => {
    const tools = new Map<string, RegisteredTool>();
    const prices = new Map<string, X402Price>();
    const middlewareByTool = new Map<string, Promise<ChargeMiddleware>>();
    const serverInfo = config.serverInfo ?? DEFAULT_SERVER_INFO;

    const register = (options: RegisterToolOptions, handler: ToolHandler, price?: X402Price): void => {
        if (tools.has(options.name)) {
            throw new LunoraError("BAD_REQUEST", `MCP tool "${options.name}" is already registered.`);
        }

        // `ToolInputSchema` (properties: `Record<string, unknown>`) is structurally
        // a valid JSON-Schema object; the SDK's `Tool.inputSchema` types property
        // values as `object` — cast to bridge the narrower value type.
        const definition: Tool = {
            annotations: options.annotations,
            description: options.description,
            inputSchema: options.inputSchema as Tool["inputSchema"],
            name: options.name,
        };

        tools.set(options.name, { definition, handler });

        if (price !== undefined) {
            prices.set(options.name, price);
        }
    };

    // Build a fresh registry-backed `Server` (the stateless transport connects one per request).
    // eslint-disable-next-line sonarjs/deprecation -- the SDK deprecates the low-level `Server` but sanctions it for advanced use; it serves our plain-JSON-Schema tools without McpServer's per-tool zod dependency
    const buildServer = async (): Promise<Server> => {
        const { CallToolRequestSchema, ListToolsRequestSchema, Server } = await loadMcpSdk();
        const server = new Server(serverInfo, { capabilities: { tools: {} } });

        server.setRequestHandler(ListToolsRequestSchema, () => {
            return { tools: [...tools.values()].map((entry) => entry.definition) };
        });

        server.setRequestHandler(CallToolRequestSchema, async (request): Promise<CallToolResult> => {
            const entry = tools.get(request.params.name);

            return reportToolCall(config.onToolCall, entry?.definition.name, async (): Promise<CallToolResult> => {
                // Unknown tools surface as an `isError` result (not a rejection), per
                // the MCP convention `callTool` follows in `tools.ts`.
                if (entry === undefined) {
                    return errorResult("NOT_FOUND", `unknown tool: ${request.params.name}`);
                }

                const callArguments = request.params.arguments ?? {};

                try {
                    // Inside the `try`: a schema the validator cannot compile or run is a tool error, not a protocol error.
                    const rejection = await argumentsRejection(entry, request.params.name, callArguments);

                    if (rejection !== undefined) {
                        return rejection;
                    }

                    return await entry.handler(callArguments);
                } catch (error: unknown) {
                    // An `isError` result, not a rejection — the SDK turns a handler
                    // rejection into a JSON-RPC protocol `error`, which a client that
                    // renders only tool results shows the model as nothing at all. On
                    // this transport the payment has ALREADY settled by the time
                    // dispatch runs, so "paid, and the model saw no answer" is the
                    // failure to avoid. Matches `compose.ts` / `tools.ts`.
                    return errorFromThrown(error);
                }
            });
        });

        return server;
    };

    // The initialised charge middleware for a paid tool, memoised (built once,
    // reused). `memoizePromise` owns the coalescing and the don't-cache-a-failure
    // eviction, so a transient facilitator outage retries on the next call.
    const gateFor = (name: string, price: X402Price): Promise<ChargeMiddleware> =>
        memoizePromise(middlewareByTool, name, async () => {
            // `@lunora/x402` is an OPTIONAL peer, imported only when a paid tool
            // is actually charged. A static import would put its dependency tree
            // (viem, the Solana kit, the x402 packages — tens of megabytes) into
            // every install of every consumer of this package, including the CLI,
            // which never charges anything.
            const create = await loadChargeMiddleware();

            return create({ ...config.charge, price }, { resource: name });
        });

    const fetchHandler: PaidMcpFetchHandler = async (request: Request, _env?: unknown, context?: PaidMcpExecutionContext): Promise<Response> => {
        // Peek the JSON-RPC body from a clone so `request` stays pristine for both
        // the charge middleware (reads headers/URL) and the transport (below).
        // Through the SHARED bounded read: a bare `request.clone().json()` here
        // buffers whatever the caller sent, and handing the result on as
        // `parsedBody` enters the transport past its size check — which left
        // this, the one unauthenticated paid surface, with no body limit at all.
        const screened = await readScreenedBody(request.clone(), config.maxRequestBytes);

        if ("response" in screened) {
            return screened.response;
        }

        const { parsedBody } = screened;

        // Hand the already-parsed body to the transport so it doesn't re-read the
        // consumed stream. `parsedBody` is `undefined` only for a GET/DELETE
        // handshake, which carries no body: `readScreenedBody` refuses a POST it
        // could not parse, so this module never has to guess whether an
        // unreadable body targeted a priced tool.
        const dispatch = async (): Promise<Response> => serveStateless(await buildServer(), request, { maxRequestBytes: config.maxRequestBytes, parsedBody });

        if (Array.isArray(parsedBody)) {
            return parsedBody.some((message) => prices.has(callToolName(message) ?? "")) ? refuseBatch() : dispatch();
        }

        const name = callToolName(parsedBody);
        const price = name === undefined ? undefined : prices.get(name);
        const entry = name === undefined ? undefined : tools.get(name);

        // Free tool, or any non-`tools/call` method (initialize, tools/list, …):
        // dispatch without a paywall. A priced name is always registered.
        if (name === undefined || price === undefined || entry === undefined) {
            return dispatch();
        }

        // Charge only for a call the transport will actually deliver. Payment is
        // settled BEFORE dispatch, and the transport's own checks (Accept,
        // Content-Type, protocol version, a JSON-RPC request with an id) and the
        // tool's `inputSchema` check run INSIDE dispatch — so a call they reject
        // would be paid for and answered with an error. The dry run below is
        // those checks, not a copy of them.
        const rejected = await transportRejection(request, parsedBody, name, entry, config.maxRequestBytes);

        if (rejected !== undefined) {
            return rejected;
        }

        const middleware = await gateFor(name, price);

        // Invoked THROUGH the context, never as a detached function.
        // `ExecutionContext.waitUntil` is receiver-bound and throws
        // `TypeError: Illegal invocation` when called unbound — and x402's
        // `reportReceipt` swallows that throw, so the paid response would still
        // land while the receipt promise was never registered.
        const deps =
            typeof context?.waitUntil === "function"
                ? {
                      waitUntil: (promise: Promise<unknown>): void => {
                          context.waitUntil?.(promise);
                      },
                  }
                : undefined;

        return middleware.handle(request, dispatch, deps);
    };

    const paidTool = (options: RegisterPaidToolOptions, handler: ToolHandler): void => {
        register(options, handler, options.price);
    };

    const tool = (options: RegisterToolOptions, handler: ToolHandler): void => {
        register(options, handler);
    };

    return { fetchHandler, paidTool, tool };
};

export type {
    PaidMcpChargeConfig,
    PaidMcpExecutionContext,
    PaidMcpFetchHandler,
    PaidMcpServer,
    PaidMcpServerConfig,
    RegisterPaidToolOptions,
    RegisterToolOptions,
    ToolHandler,
};
export { createPaidMcpServer };
