/**
 * Serve a Lunora MCP server over **OAuth-protected** Streamable HTTP, using
 * better-auth's MCP plugin as the authorization layer.
 *
 * `./http`'s `createMcpFetchHandler` serves anyone who can reach the URL. That
 * is right for a stdio binary on a developer's laptop and wrong for a public
 * endpoint: the tools carry the deployment's admin bearer, so the network path
 * IS the authorization. This module closes that by mounting the same handler
 * behind an OAuth 2.1 gate — the one MCP clients already know how to walk, via
 * the RFC 9728 protected-resource metadata better-auth's `mcp()` plugin serves.
 *
 * # Wiring
 *
 * The authorization server is a better-auth instance running the `mcp` plugin;
 * the resource server is this handler. On the same Worker:
 *
 * ```ts
 * import { createAuth } from "@lunora/auth";
 * import { jwt } from "@lunora/auth/plugins";
 * import { mcp, requireMcpAuth } from "@lunora/auth/plugins/mcp";
 * import { createAuthedMcpFetchHandler, mcpTokenScopes } from "@lunora/mcp";
 *
 * const resource = "https://api.example.com/mcp";
 *
 * const auth = createAuth({
 *     database: env.DB,
 *     secret: env.AUTH_SECRET,
 *     plugins: [jwt(), mcp({ loginPage: "/login", consentPage: "/consent", resource, scopes: ["lunora:read", "lunora:write"] })],
 * });
 *
 * export const handleMcp = createAuthedMcpFetchHandler({
 *     // `resource` is required: tokens are audience-bound to it.
 *     protect: (handler) => requireMcpAuth(auth, handler, { requiredScopes: ["lunora:read"], resource }),
 *     server: (claims) => ({
 *         // Writes need a second scope the read-only token does not carry.
 *         allowWrites: mcpTokenScopes(claims).has("lunora:write"),
 *         token: env.LUNORA_ADMIN_TOKEN,
 *         url: env.LUNORA_URL,
 *     }),
 * });
 * ```
 *
 * `mcp()` must declare the `lunora:*` scopes: left out, it falls back to the
 * OIDC defaults and no client can be granted `lunora:read` at all. The
 * protected-resource and authorization-server metadata the 401 challenge sends
 * clients to sit outside `/api/auth/*`; a worker built with `.auth(...)` serves
 * them itself (after the app's own routes), and a hand-composed one routes the
 * paths `mcpDiscoveryPaths(resource)` returns to `auth.handler`.
 * `__tests__/authed-http.e2e.test.ts` runs this exact wiring against a real
 * better-auth instance.
 *
 * # Step-up for writes
 *
 * With `stepUp: { scope, challenge }` (`challenge` being
 * `createInsufficientScopeError` from `@lunora/auth/plugins`) a token lacking the
 * scope still lists the write and agent tools, and a `tools/call` to one throws
 * the challenge, which the gate answers with a 403 `insufficient_scope` naming
 * the scope — so the client can re-authorize instead of never learning the
 * tools exist.
 *
 * `protect` is a lambda rather than an `auth` instance on purpose. better-auth
 * is not a dependency of this package (see the note on {@link McpAuthProtect}),
 * and the same seam accepts either better-auth entry point unchanged:
 * `requireMcpAuth(auth, handler, opts)` when the resource server shares a
 * deployment with the authorization server, or
 * `createMcpProtectedRequestHandler(…, handler)` when it does not — that form
 * takes explicit verification options instead of an auth instance.
 *
 * # Why `server` takes the claims
 *
 * A gate that only answers yes/no gives every authorized agent the same
 * capabilities, which throws away the scopes the token was issued with. Passing
 * the verified claims into the server factory is what lets one endpoint serve a
 * read-only agent and a read-write one from the same code — the write tools are
 * omitted from `tools/list` *and* refused at dispatch for the former, because
 * `allowWrites` is resolved per request rather than per deployment.
 */
import type { LunoraAdminClient } from "@lunora/client/admin";
import { LunoraError } from "@lunora/errors";

import { isAgentToolName } from "./agent-tools";
import type { McpFetchHandler } from "./serve-stateless";
import { readScreenedBody, serveStateless } from "./serve-stateless";
import type { LunoraMcpServerOptions } from "./server-options";
import { lazyClient, resolveClient } from "./server-options";
import callToolName from "./tool-call";
import { SCOPED_GATES, scopeForTool, WRITE_TOOL_NAMES } from "./tools";

/**
 * The verified access-token payload better-auth hands a protected handler.
 *
 * A JWT payload is an open bag of claims, so this is deliberately an index
 * signature with the two entries this module reads named. It is structurally
 * satisfied by `jose`'s `JWTPayload`, which is what better-auth passes.
 */
interface McpAccessTokenClaims {
    readonly [claim: string]: unknown;
    /** Space-delimited granted scopes (RFC 6749 §3.3). */
    readonly scope?: unknown;
    /** Subject — the user the token was issued for. */
    readonly sub?: string;
}

/**
 * The MCP auth gate: wraps a claims-aware handler into a plain fetch handler.
 *
 * Declared structurally here rather than imported from `@better-auth/mcp`,
 * following the same rule `./paid` follows for `@lunora/x402`: a type import
 * from a package this one does not depend on puts that package's `.d.ts` into
 * the build graph, and a consumer that never installs it never builds it
 * either — so the dts bundler looks for a `dist/` that does not exist and fails
 * the build. Structural typing costs nothing here because this module never
 * inspects the gate; it only applies it.
 *
 * Both better-auth entry points partially apply to this shape:
 * `(handler) => requireMcpAuth(auth, handler, opts)` and
 * `(handler) => createMcpProtectedRequestHandler(options, handler)`.
 */
type McpAuthProtect = (handler: (request: Request, claims: McpAccessTokenClaims) => Promise<Response>) => McpFetchHandler;

/** Server options, or a function deriving them from the request's verified claims. No `elicitWrites`: a stateless request has no session to ask. */
type AuthedMcpServerOptions =
    | ((claims: McpAccessTokenClaims) => Omit<LunoraMcpServerOptions, "elicitWrites"> | Promise<Omit<LunoraMcpServerOptions, "elicitWrites">>)
    | Omit<LunoraMcpServerOptions, "elicitWrites">;

interface AuthedMcpFetchHandlerOptions {
    /**
     * Largest accepted request body, in bytes — enforced while the body streams
     * in, not after it is buffered. Defaults to `DEFAULT_MAX_REQUEST_BYTES`
     * (128 KiB), which a value that is not a non-negative safe integer also
     * falls back to.
     */
    maxRequestBytes?: number;

    /**
     * The OAuth gate to mount the MCP server behind. Pass
     * `(handler) => requireMcpAuth(auth, handler, opts)` from
     * `@lunora/auth/plugins/mcp`.
     */
    protect: McpAuthProtect;

    /**
     * The Lunora MCP server to serve once a request is authorized — either a
     * fixed options object, or a function of the verified token claims so tool
     * exposure can follow the scopes the token actually carries.
     */
    server: AuthedMcpServerOptions;

    /**
     * Step-up for the side-effecting tools: the write tools
     * (`lunora_run_mutation` / `lunora_run_action`) and the agent tools (each
     * `agent_<name>` and `lunora_agent_status`, since starting a durable run is a
     * side effect). A token without `scope` still sees them in `tools/list`, and
     * a `tools/call` to one throws `challenge([scope])` instead of running, so the
     * client can re-authorize for the scope and retry. Unset, tools follow
     * `allowWrites` / `allowAgents` alone. The raw-row and observability families
     * need their own token scopes with or without `stepUp`; without it a call
     * without the scope is refused as a tool error, not challenged.
     */
    stepUp?: {
        /**
         * Build the error that makes the gate answer 403 `insufficient_scope`
         * naming `scopes`. Pass `createInsufficientScopeError` from
         * `@lunora/auth/plugins`: better-auth only turns an error that factory
         * created into the challenge.
         */
        challenge: (scopes: string[]) => unknown;

        /** The scope a call to a side-effecting tool needs, e.g. `"lunora:write"`. */
        scope: string;
    };
}

/**
 * Parse an access token's `scope` claim into a set.
 *
 * RFC 6749 §3.3 makes `scope` a space-delimited string, and better-auth issues
 * it that way; anything else (absent, or a non-string an extension wrote)
 * yields an empty set rather than throwing, so a scope check on a malformed
 * token denies instead of crashing the tool call.
 */
const mcpTokenScopes = (claims: McpAccessTokenClaims): ReadonlySet<string> => {
    if (typeof claims.scope !== "string") {
        return new Set<string>();
    }

    return new Set(claims.scope.split(" ").filter((scope) => scope !== ""));
};

/**
 * Open the raw-row and observability families only when the token carries their
 * scope. The scope is a second gate on top of the caller's own opt-in, not a grant:
 * a scope with no `allowDataReads` / `allowObservability` still opens nothing.
 * `createLunoraMcpServer` then also requires the env-or-constructor opt-in and a
 * resolved admin token.
 */
const withTokenScopes = (server: LunoraMcpServerOptions, scopes: ReadonlySet<string>): LunoraMcpServerOptions => {
    const scoped = { ...server };

    for (const { flag, scope } of SCOPED_GATES) {
        scoped[flag] = server[flag] === true && scopes.has(scope);
    }

    return scoped;
};

/**
 * Every scope the messages' tool calls need: the step-up scope for a write or
 * agent tool, and the family's own scope for a raw-row or observability tool
 * whose family is open on `server` (the scope never opens a closed family). A
 * batch is checked message by message, so a call tucked inside one is named.
 */
const requiredScopes = (messages: ReadonlyArray<unknown>, server: LunoraMcpServerOptions, stepUpScope: string): Set<string> => {
    const required = new Set<string>();
    const agents = server.agents ?? [];

    for (const message of messages) {
        const name = callToolName(message);

        if (name === undefined) {
            continue;
        }

        if (WRITE_TOOL_NAMES.has(name) || isAgentToolName(name, agents)) {
            required.add(stepUpScope);
        }

        const familyScope = scopeForTool(name, server);

        if (familyScope !== undefined) {
            required.add(familyScope);
        }
    }

    return required;
};

/**
 * Build an OAuth-protected stateless Streamable-HTTP fetch handler for a Lunora
 * MCP server.
 *
 * Unauthenticated requests never reach the MCP server at all: `protect` answers
 * them with the RFC 9728 `WWW-Authenticate` challenge that starts the client's
 * authorization flow. An authorized request builds a fresh proxy server from
 * `server` (resolved against the verified claims) and serves it through
 * {@link serveStateless}, exactly as the unprotected `createMcpFetchHandler`
 * does — the transport behaviour is identical, only the gate is new.
 *
 * A fixed `server` object names one deployment, so its `LunoraAdminClient` is
 * resolved once and shared: the public-function registry memo in `./tools` is
 * keyed by client identity and never hits when each request builds its own. The
 * `(claims) => …` form decides the deployment and token per request, so it
 * shares a client per distinct `(url, token, fetch)` instead (bounded LRU).
 */
const CLIENT_MEMO_LIMIT = 256;

const createAuthedMcpFetchHandler = (options: AuthedMcpFetchHandlerOptions): McpFetchHandler => {
    const { maxRequestBytes, stepUp } = options;

    // For a caller the type cannot see (plain JS, a cast): a scope that cannot
    // raise its challenge would let every side-effecting call through.
    if (stepUp !== undefined && (typeof stepUp.scope !== "string" || stepUp.scope === "" || typeof stepUp.challenge !== "function")) {
        throw new LunoraError("MCP_STEP_UP_MISCONFIGURED", "createAuthedMcpFetchHandler: `stepUp` needs a non-empty `scope` and a `challenge` function.");
    }

    // A static `server` is checked now, so a misconfiguration throws when the handler is built; its client is built on the
    // first request, since that loads `@lunora/client/admin`, which a Worker keeps out of its startup graph.
    const staticClient = typeof options.server === "function" ? undefined : lazyClient(options.server);

    // The `(claims) => …` form yields url/token/fetch per request; reuse one client per
    // distinct triple so the function-list memo in `./tools` (keyed by client) can hit.
    // Insertion-ordered Map as an LRU: a hit is re-inserted, the oldest key is evicted.
    // Holds the promise, so two first requests for one triple share the client instead of each building one.
    const clients = new Map<string, { client: Promise<LunoraAdminClient>; fetch: LunoraMcpServerOptions["fetch"] }>();
    const clientFor = (base: LunoraMcpServerOptions): Promise<LunoraAdminClient> => {
        if (base.client !== undefined || base.url === undefined || base.token === undefined || base.token.length === 0) {
            return resolveClient(base);
        }

        const key = JSON.stringify([base.url, base.token]);
        const hit = clients.get(key);

        if (hit !== undefined && hit.fetch === base.fetch) {
            clients.delete(key);
            clients.set(key, hit);

            return hit.client;
        }

        const client = resolveClient(base);

        clients.delete(key);
        clients.set(key, { client, fetch: base.fetch });

        if (clients.size > CLIENT_MEMO_LIMIT) {
            clients.delete(clients.keys().next().value as string);
        }

        return client;
    };

    const clientOf = (base: LunoraMcpServerOptions): Promise<LunoraAdminClient> => (staticClient === undefined ? clientFor(base) : staticClient());

    return options.protect(async (request: Request, claims: McpAccessTokenClaims): Promise<Response> => {
        const scopes = mcpTokenScopes(claims);
        const { server } = options;
        const base: LunoraMcpServerOptions = typeof server === "function" ? await server(claims) : server;

        let parsedBody: unknown;

        if (stepUp !== undefined) {
            // Peek the message through the same bounded read the transport uses, and
            // hand it on so the stream is read once. A body that is too large or not
            // JSON is refused here, before any tool can run.
            const screened = await readScreenedBody(request, maxRequestBytes);

            if ("response" in screened) {
                return screened.response;
            }

            ({ parsedBody } = screened);

            // A batch is refused by the transport whatever it holds; the check is per
            // message so a call tucked inside one is challenged rather than relying
            // on that. The agent tool names come from the resolved server, since a
            // `toolName` override renames them.
            const messages: unknown[] = Array.isArray(parsedBody) ? parsedBody : [parsedBody];
            const missing = [...requiredScopes(messages, base, stepUp.scope)].filter((scope) => !scopes.has(scope));

            if (missing.length > 0) {
                throw stepUp.challenge(missing);
            }
        }

        // Resolved after the step-up screen so a misconfigured `server` still fails where it did.
        // The agent tools run as the token's user, never as one `server` named; a token with no
        // subject gets no agent tools, since a run it started would be ownerless and open to
        // anyone holding the thread key.
        const subject = typeof claims.sub === "string" && claims.sub.length > 0 ? claims.sub : undefined;
        const resolved = withTokenScopes(
            { ...base, agentUserId: subject, client: await clientOf(base), ...(subject === undefined ? { allowAgents: false } : {}) },
            scopes,
        );

        // `import()`ed here, not at module scope: see `createMcpFetchHandler`.
        const { createLunoraMcpServer } = await import("./server");

        return await serveStateless(await createLunoraMcpServer(resolved), request, { maxRequestBytes, parsedBody });
    });
};

export type { AuthedMcpFetchHandlerOptions, AuthedMcpServerOptions, McpAccessTokenClaims, McpAuthProtect };
export { createAuthedMcpFetchHandler, mcpTokenScopes };
