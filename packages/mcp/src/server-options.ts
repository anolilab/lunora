/**
 * The Lunora MCP server's options and the client they resolve to, kept apart
 * from `./server` so the HTTP handlers can validate their options when they are
 * built without loading `@modelcontextprotocol/sdk`: the handlers `import()` the
 * server per request, which keeps the SDK out of a Worker's startup graph.
 */
import type { LunoraAdminClient } from "@lunora/client/admin";
import { LunoraError } from "@lunora/errors";

import type { McpAgentExposure } from "./agent-tools";
import type { OnToolCall } from "./tool-metrics";

interface LunoraMcpServerOptions {
    /** Wall-clock budget a single agent tool call awaits before returning a pending result. */
    agentMaxWaitMs?: number;

    /** Delay between agent thread-status polls. */
    agentPollIntervalMs?: number;
    /** The agents this server fronts as MCP tools (see `allowAgents`). */
    agents?: ReadonlyArray<McpAgentExposure>;

    /**
     * The verified user the agent tools start and read runs as. Set, `agents:agentRun`,
     * `agents:agentThread` and `agents:agentMessages` are dispatched with this user forwarded
     * beside the admin bearer, so each thread the tools start is owned by them and only they
     * can read or continue it. `createAuthedMcpFetchHandler` sets it from the access token's
     * `sub`, over whatever `server` returned. Unset, the tools call through the admin client,
     * which resolves to no user, so every thread they start is ownerless and readable by
     * anyone who holds its key. Only pass an id you have verified. The dispatch route takes
     * the deployment's root admin token only, so with it set `token` must be that token: a
     * named admin token is refused there with `DISPATCH_UNAUTHENTICATED`.
     */
    agentUserId?: string;

    /**
     * Expose the per-agent tools (`agent_<name>` + the generic
     * `lunora_agent_status`). Defaults to `false`, mirroring `allowWrites`:
     * starting a durable agent run is a side effect, so the agent tools are
     * omitted from the advertised list AND refused at dispatch unless explicitly
     * opted in. Only takes effect together with a non-empty `agents` list.
     */
    allowAgents?: boolean;

    /**
     * Expose `lunora_find_related`, which returns raw table rows read through the
     * admin writer, so RLS policies and column masks do not apply. Defaults to
     * `false`, for the same reason as `allowObservability`. Only takes effect
     * when a `token` resolved. On the OAuth-protected path the verified token must
     * also carry the data-read scope (see `DATA_READ_SCOPE` in `./tools`).
     */
    allowDataReads?: boolean;

    /**
     * Expose the observability tools (`lunora_get_logs`, `lunora_get_issues`,
     * `lunora_get_alerts`, `lunora_get_advisories`, `lunora_get_query_insights`,
     * `lunora_get_migration_status`). Defaults to `false`, mirroring
     * `allowWrites`: they are read-only, but every row they return — log lines,
     * request metadata, grouped error messages — is production user data that
     * lands in the model's context and therefore at its provider. Holding the
     * admin bearer is not consent to ship that, so it is a separate opt-in;
     * without it the tools are omitted from the advertised list AND refused at
     * dispatch. Only takes effect when a `token` resolved. On the OAuth-protected
     * path the verified token must also carry the observability scope (see
     * `OBSERVABILITY_SCOPE` in `./tools`); this option stays the outer gate.
     */
    allowObservability?: boolean;

    /**
     * Expose the write tools (`lunora_run_mutation` / `lunora_run_action`).
     * Defaults to `false`: the server is READ-ONLY unless explicitly opted in,
     * so a prompt-injected or misaligned agent can't mutate the deployment with
     * the configured token. When false the write tools are omitted from the
     * advertised tool list AND refused at dispatch.
     */
    allowWrites?: boolean;

    /**
     * Pre-built client (test injection). When omitted a `LunoraAdminClient` is
     * created from `url`/`token`/`fetch`.
     */
    client?: LunoraAdminClient;

    /**
     * Confirm a write by asking the person through the client (MCP elicitation)
     * instead of the digest handshake, when the client declared that capability at
     * `initialize`. Only meaningful on a transport that carries a session: the stdio
     * entry points turn it on, the stateless HTTP handlers force it off, and a
     * session transport you wire yourself opts in here. It changes how a write the
     * server already allows is confirmed, never what is allowed: `allowWrites` and the
     * token scopes still decide that first. Defaults to `false`.
     */
    elicitWrites?: boolean;
    /** `fetch` implementation; defaults to the ambient global. */
    fetch?: typeof fetch;
    /** Told about every finished `tools/call`: the tool, whether it failed and how long it took. See `recordToolCall`. */
    onToolCall?: OnToolCall;

    /**
     * Bearer token sent on every RPC. **Required** alongside `url`, and it must
     * be the deployment's **admin bearer**: the introspection/allowlist path
     * every tool depends on (`lunora_list_functions`, `lunora_list_tables`, and
     * the `assertRunnable` precheck that runs before every `run` tool) hits
     * admin-gated `/_lunora/admin/*` routes, so no scoped/app token works
     * today — it would 403 (`ADMIN_FORBIDDEN`) on the first tool call. The
     * read-only guarantee is therefore NOT enforced by the token's scope; it is
     * enforced in-process via `allowWrites: false` (the default), which omits
     * the write tools from the advertised list and refuses them at dispatch.
     *
     * Because EVERY tool needs it, omitting it is a misconfiguration rather than
     * a reduced-capability mode, and `createLunoraMcpServer` says so at
     * construction instead of advertising a surface that 403s on first use. The
     * one exception is the `client` injection seam (tests / a pre-authenticated
     * client), where this server cannot know what the client can reach and so
     * reads "unknown" fail-closed: the privileged observability tools stay
     * unadvertised and are refused at dispatch.
     */
    token?: string;
    /** Base URL of the deployed Lunora Worker. Required unless `client` is given. */
    url?: string;
    /** Version reported in the `initialize` handshake. Defaults to the version bundled at build time. */
    version?: string;
}

/** What a valid set of options yields a client from: one that was handed in, or the three things one is built from. */
type ClientSource = { client: LunoraAdminClient } | { fetch: LunoraMcpServerOptions["fetch"]; token: string; url: string };

/**
 * Reject options that cannot yield an admin client, without loading the client, and return what they yield one from. The
 * HTTP handlers call it when they are built, so a misconfiguration throws there and not on the first request.
 */
const assertClientOptions = (options: LunoraMcpServerOptions): ClientSource => {
    if (options.client !== undefined) {
        // The type already says so; this catches a JS caller or a cast, which would
        // otherwise fail on the first tool call with `listFunctions is not a function`.
        // It probes the one admin method every tool needs rather than
        // `isLunoraAdminClient`, so an injected stub need only carry what MCP calls.
        if (typeof (options.client as Partial<LunoraAdminClient>).listFunctions !== "function") {
            throw new LunoraError("INTERNAL", "createLunoraMcpServer needs a LunoraAdminClient (`@lunora/client/admin`), not a plain LunoraClient.");
        }

        return { client: options.client };
    }

    if (options.url === undefined) {
        throw new LunoraError("INTERNAL", "createLunoraMcpServer requires either a `client` or a `url`");
    }

    if (options.token === undefined || options.token.length === 0) {
        throw new LunoraError(
            "UNAUTHENTICATED",
            "createLunoraMcpServer requires a `token` (LUNORA_ADMIN_TOKEN) alongside `url`: every tool reaches admin-gated /_lunora/admin/* routes, so an unauthenticated server can only 403. Writes stay off unless `allowWrites` is set.",
        );
    }

    return { fetch: options.fetch, token: options.token, url: options.url };
};

/**
 * `@lunora/client/admin` is `import()`ed here, when a request needs a client, so a Worker that mounts an MCP handler keeps the
 * client out of its startup graph.
 */
const buildClient = async (source: ClientSource): Promise<LunoraAdminClient> => {
    if ("client" in source) {
        return source.client;
    }

    const { LunoraAdminClient: AdminClient } = await import("@lunora/client/admin");
    const client = new AdminClient({ fetch: source.fetch, url: source.url });

    // The operator's static admin credential: it has no user behind it, so the identity is named for the credential holder.
    client.setAuthToken(source.token, "mcp-admin");

    return client;
};

/**
 * Build the `LunoraAdminClient` the tools dispatch against, once per call. For a client that outlives one request use
 * {@link lazyClient}: `listFunctionsCached` in `./tools` keys its memo on client identity, so a fresh client per request
 * turns every tool call back into two admin round trips.
 */
const resolveClient = async (options: LunoraMcpServerOptions): Promise<LunoraAdminClient> => buildClient(assertClientOptions(options));

/**
 * The options are checked now, so a misconfiguration throws when the handler is built, and the client is built on the first
 * call and shared by every later one. The promise is what is kept, so two first requests share one client.
 */
const lazyClient = (options: LunoraMcpServerOptions): (() => Promise<LunoraAdminClient>) => {
    const source = assertClientOptions(options);
    let client: Promise<LunoraAdminClient> | undefined;

    return () => {
        client ??= buildClient(source);

        return client;
    };
};

export type { LunoraMcpServerOptions };
export { assertClientOptions, lazyClient, resolveClient };
