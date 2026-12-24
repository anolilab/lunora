/**
 * Serve a Lunora MCP server over **Streamable HTTP** — the remote transport MCP
 * clients use when they connect over the network instead of spawning the
 * `lunora-mcp` stdio binary. The handler is a Web-Standard `fetch` function
 * (`Request` → `Response`), so it runs unchanged on Cloudflare Workers, Node
 * 18+, Deno, and Bun.
 *
 * It runs **stateless**: each request builds a fresh `Server` + transport (no
 * session id, buffered JSON responses), which suits a short-lived RPC proxy and
 * needs no cross-request session store. This HTTP boundary is also the seam paid
 * MCP tools gate on — an HTTP request can carry `PAYMENT-SIGNATURE`, which stdio cannot.
 *
 * The transport plumbing itself lives in `./serve-stateless`, which this module
 * re-exports unchanged; keeping it there lets the Workers-safe `./docs` surface
 * reuse it without pulling in this module's `./server` import, which reads
 * `package.json` off disk at load time.
 */
import type { McpFetchHandler } from "./serve-stateless";
import { rpcError, serveStateless } from "./serve-stateless";
import type { LunoraMcpServerOptions } from "./server-options";
import { lazyClient } from "./server-options";

/** {@link createMcpFetchHandler} options: the server's, plus this transport's origin allowlist and body limit. No `elicitWrites`: a stateless request has no session to ask. */
export interface McpFetchHandlerOptions extends Omit<LunoraMcpServerOptions, "elicitWrites"> {
    /**
     * Browser origins that may call this handler, each as the browser sends it
     * (`"https://inspector.example.com"`). A request carrying any other `Origin`
     * is answered 403; one carrying none, which is every non-browser MCP client,
     * is not affected. Empty by default. The handler sends no CORS headers, so a
     * cross-origin browser client needs those from wherever it is mounted.
     */
    allowedOrigins?: ReadonlyArray<string>;

    /**
     * Largest accepted request body, in bytes — enforced while the body streams
     * in, not after it is buffered. Defaults to `DEFAULT_MAX_REQUEST_BYTES`
     * (128 KiB), which a value that is not a non-negative safe integer also
     * falls back to.
     */
    maxRequestBytes?: number;
}

/**
 * Build a stateless Streamable-HTTP fetch handler for a Lunora MCP server. Each
 * invocation constructs a fresh proxy server and serves the request through
 * {@link serveStateless}.
 *
 * The `LunoraAdminClient` is built ONCE, on the first request, and shared by every request: it is
 * the same deployment on each one, and the public-function registry memo in
 * `./tools` is keyed by client identity, so a per-request client would re-fetch
 * that registry on every tool call. A misconfiguration (`url` without `token`)
 * still throws when the handler is built rather than on first request,
 * which is where `createLunoraMcpServer` already documents reporting it.
 *
 * The server module, and with it `@modelcontextprotocol/sdk` and the client, is `import()`ed on
 * the first request rather than when the handler is built, so a Worker that
 * mounts this handler keeps both out of its startup graph.
 *
 * The handler authenticates nobody, so it refuses browser origins it was not
 * told about: DNS rebinding lets any web page reach a server on the visitor's
 * own machine or network. The request's own host is no exception, since a
 * rebound page is same-origin with the address it was rebound to.
 */
export const createMcpFetchHandler = (options: McpFetchHandlerOptions): McpFetchHandler => {
    const clientOf = lazyClient(options);

    return async (request: Request): Promise<Response> => {
        const origin = request.headers.get("origin");

        if (origin !== null && !options.allowedOrigins?.includes(origin)) {
            return rpcError(403, -32_600, "origin not allowed: list it in `allowedOrigins`");
        }

        const { createLunoraMcpServer } = await import("./server");

        return await serveStateless(await createLunoraMcpServer({ ...options, client: await clientOf() }), request, {
            maxRequestBytes: options.maxRequestBytes,
        });
    };
};

export { DEFAULT_MAX_REQUEST_BYTES, type McpFetchHandler, serveStateless, type ServeStatelessOptions } from "./serve-stateless";
