/**
 * OAuth-protected Model Context Protocol servers, pairing with `@lunora/mcp`, whose
 * `createAuthedMcpFetchHandler` mounts a Lunora MCP server behind `requireMcpAuth`.
 * `mcp` is better-auth's, recording its `resource` so the Lunora worker can serve the
 * metadata outside the auth base path. `requireMcpAuth(auth, handler, opts)` is Lunora's
 * wrapper for a route on the same deployment as the authorization server; it makes
 * `resource` required. `createMcpProtectedRequestHandler(options, handler)` is the
 * split-deployment form for a resource server that only holds verification config.
 * `mcpDiscoveryPaths` names the two `.well-known` paths, for routing them by hand.
 *
 * Needs `@better-auth/mcp`, `@better-auth/oauth-provider`, optional peers of `@lunora/auth`. Install them at the same version as your
 * `better-auth`: a plugin built for a newer core fails to link against an older one.
 *
 * ```sh
 * pnpm add "@better-auth/mcp@<your better-auth version>" "@better-auth/oauth-provider@<your better-auth version>"
 * ```
 */
export type { LunoraRequireMcpAuthOptions } from "./mcp-auth";
export { mcp, mcpDiscoveryPaths, requireMcpAuth } from "./mcp-auth";
export { createMcpProtectedRequestHandler } from "@better-auth/mcp";
