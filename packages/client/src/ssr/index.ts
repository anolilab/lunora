/**
 * `@lunora/client/ssr` — the framework-neutral server contract that every Lunora
 * meta-framework adapter (React, Solid, Svelte, Vue) depends on. It owns the
 * server-side seam: a request-scoped HTTP RPC client, session resolution from
 * the inbound request, query preloading, and the dehydrate/serialize helpers
 * for handing a preloaded snapshot to the client. Nothing here opens a
 * WebSocket or touches a UI framework, so it is safe to import from any SSR
 * loader.
 */

export type { ArgsOf, FunctionReference, Preloaded, ReturnOf } from "../index";
export { preloadedQueryResult, preloadQuery } from "../index";
export type { AuthLike, HeadersSource, ServerSession } from "./get-server-session";
export { getServerSession, requireServerSession } from "./get-server-session";
export { deserializePreloaded, serializePreloaded } from "./serialize-preloaded";
export type { ServerClientOptions } from "./server-client";
export { createServerClient } from "./server-client";
